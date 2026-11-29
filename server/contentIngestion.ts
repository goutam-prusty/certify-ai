import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Type } from '@google/genai';
import { parse as parseCsv } from 'csv-parse/sync';
import mammoth from 'mammoth';
import { extractText } from 'unpdf';
import * as XLSX from 'xlsx';
import {
  computeQuestionFingerprint,
  computeTextSimilarity,
} from '../src/lib/questionEngine.ts';
import type {
  Certification,
  ImportCandidateFlashcard,
  ImportCandidateMaterial,
  ImportCandidateQuestion,
  ImportJobRecord,
  ImportJobStatus,
  ImportStepEvent,
  ImportValidationIssue,
  MatchingPair,
  OrderingItem,
  QuestionDifficulty,
  QuestionOption,
  QuestionType,
  SourceDocumentRecord,
} from '../src/types/models.ts';
import { executeInstrumentedGeminiCall } from './aiService.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const JOBS_FILE = path.join(DATA_DIR, 'import-jobs.json');

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB per file

export const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.docx',
  '.md',
  '.markdown',
  '.txt',
  '.json',
  '.csv',
  '.xlsx',
]);

const ALLOWED_MIMES_BY_EXT: Record<string, Set<string>> = {
  '.pdf': new Set(['application/pdf', 'application/x-pdf', 'application/octet-stream']),
  '.docx': new Set([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
    'application/octet-stream',
  ]),
  '.xlsx': new Set([
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/zip',
    'application/octet-stream',
  ]),
  '.md': new Set(['text/markdown', 'text/x-markdown', 'text/plain', 'application/octet-stream']),
  '.markdown': new Set(['text/markdown', 'text/x-markdown', 'text/plain', 'application/octet-stream']),
  '.txt': new Set(['text/plain', 'application/octet-stream']),
  '.json': new Set(['application/json', 'text/json', 'text/plain', 'application/octet-stream']),
  '.csv': new Set(['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel', 'application/octet-stream']),
};

const VALID_QUESTION_TYPES = new Set<QuestionType>([
  'single_choice',
  'multi_select',
  'true_false',
  'scenario',
  'troubleshooting',
  'case_study',
  'matching',
  'ordering',
]);

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function assertSafeUploadPath(storageKey: string): string {
  const safeBase = path.basename(storageKey);
  if (!safeBase || safeBase !== storageKey || !/^[a-zA-Z0-9._-]+$/.test(safeBase)) {
    throw new Error('Invalid storage key.');
  }
  const resolved = path.resolve(UPLOADS_DIR, safeBase);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Path traversal blocked.');
  }
  return resolved;
}

export interface UploadedFileInput {
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}

export interface ExistingQuestionRef {
  questionId: string;
  questionText: string;
  contentFingerprint?: string;
}

/**
 * Strict server-side file validation: extension, MIME, size, and binary magic bytes.
 */
export function validateUploadedFile(file: UploadedFileInput): {
  extension: string;
  sanitizedName: string;
  sha256: string;
} {
  if (!file.buffer || file.buffer.length === 0) {
    throw new Error(`File "${file.originalName}" is empty.`);
  }
  if (file.buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error(
      `File "${file.originalName}" exceeds the 10 MB limit (${Math.round(file.buffer.length / (1024 * 1024))} MB).`,
    );
  }

  const baseName = path.basename(file.originalName || 'upload').replace(/[^\w.\-\s()]/g, '_').slice(0, 180);
  const ext = path.extname(baseName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Unsupported file format "${ext || 'unknown'}". Supported formats: PDF, DOCX, Markdown, TXT, JSON, CSV, XLSX.`,
    );
  }

  const normalizedMime = (file.mimeType || 'application/octet-stream').toLowerCase().split(';')[0].trim();
  const allowedMimes = ALLOWED_MIMES_BY_EXT[ext];
  if (allowedMimes && !allowedMimes.has(normalizedMime)) {
    throw new Error(`Invalid MIME type "${normalizedMime}" for ${ext} file "${baseName}".`);
  }

  // Magic-byte & content signature validation (never trust filenames or client MIME alone)
  if (ext === '.pdf') {
    const sig = file.buffer.subarray(0, 5).toString('ascii');
    if (sig !== '%PDF-') {
      throw new Error(`File "${baseName}" failed PDF signature validation (expected %PDF- header).`);
    }
  } else if (ext === '.docx' || ext === '.xlsx') {
    const isZip =
      file.buffer.length >= 4 &&
      file.buffer[0] === 0x50 &&
      file.buffer[1] === 0x4b &&
      (file.buffer[2] === 0x03 || file.buffer[2] === 0x05) &&
      (file.buffer[3] === 0x04 || file.buffer[3] === 0x06);
    if (!isZip) {
      throw new Error(`File "${baseName}" is not a valid OpenXML (${ext.toUpperCase()}) archive.`);
    }
  } else {
    // Text-based formats must not contain NUL bytes
    if (file.buffer.includes(0x00)) {
      throw new Error(`File "${baseName}" contains binary NUL bytes and is not valid UTF-8 text.`);
    }
    if (ext === '.json') {
      try {
        JSON.parse(file.buffer.toString('utf-8'));
      } catch (err) {
        throw new Error(
          `File "${baseName}" is not valid JSON: ${err instanceof Error ? err.message : 'syntax error'}`,
        );
      }
    }
  }

  const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
  return { extension: ext, sanitizedName: baseName, sha256 };
}

function readAllJobs(): ImportJobRecord[] {
  ensureDirs();
  if (!fs.existsSync(JOBS_FILE)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(JOBS_FILE, 'utf-8'));
    return Array.isArray(parsed) ? (parsed as ImportJobRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAllJobs(jobs: ImportJobRecord[]): void {
  ensureDirs();
  fs.writeFileSync(JOBS_FILE, JSON.stringify(jobs.slice(-100), null, 2), 'utf-8');
}

function upsertJob(job: ImportJobRecord): void {
  const jobs = readAllJobs();
  const idx = jobs.findIndex((j) => j.jobId === job.jobId);
  if (idx >= 0) {
    jobs[idx] = job;
  } else {
    jobs.push(job);
  }
  writeAllJobs(jobs);
}

export function listImportJobs(): ImportJobRecord[] {
  return readAllJobs().sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export function getImportJobById(jobId: string): ImportJobRecord | null {
  return readAllJobs().find((j) => j.jobId === jobId) || null;
}

export function updateImportJobStatus(
  jobId: string,
  status: ImportJobStatus,
  detail: string,
  extras?: { contentVersionId?: string; errorMessage?: string },
): ImportJobRecord | null {
  const job = getImportJobById(jobId);
  if (!job) return null;
  const now = new Date().toISOString();
  job.status = status;
  job.updatedAt = now;
  job.steps.push({ status, timestamp: now, detail });
  if (extras?.contentVersionId) job.contentVersionId = extras.contentVersionId;
  if (extras?.errorMessage !== undefined) job.errorMessage = extras.errorMessage;
  upsertJob(job);
  return job;
}

export function deleteImportJob(jobId: string): boolean {
  const jobs = readAllJobs();
  const target = jobs.find((j) => j.jobId === jobId);
  if (!target) return false;
  // Clean up stored files safely
  for (const doc of target.documents) {
    try {
      const p = assertSafeUploadPath(doc.storageKey);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {
      // ignore missing files
    }
  }
  writeAllJobs(jobs.filter((j) => j.jobId !== jobId));
  return true;
}

// ---------------------------------------------------------------------------
// Domain & Question Type Normalization Helpers
// ---------------------------------------------------------------------------
function resolveDomainId(
  rawDomain: string | undefined,
  certification: Certification,
): { domainId: string; warning?: string } {
  const domains = certification.domains || [];
  if (domains.length === 0) {
    return { domainId: rawDomain?.trim() || 'general' };
  }
  if (!rawDomain || !rawDomain.trim()) {
    return {
      domainId: domains[0].domainId,
      warning: `Missing domain reference; defaulted to "${domains[0].name}".`,
    };
  }
  const needle = rawDomain.trim().toLowerCase();
  const exact = domains.find(
    (d) => d.domainId.toLowerCase() === needle || d.name.toLowerCase() === needle,
  );
  if (exact) return { domainId: exact.domainId };

  const partial = domains.find(
    (d) => d.name.toLowerCase().includes(needle) || needle.includes(d.name.toLowerCase()),
  );
  if (partial) return { domainId: partial.domainId };

  return {
    domainId: domains[0].domainId,
    warning: `Domain "${rawDomain}" did not match certification blueprint; mapped to "${domains[0].name}".`,
  };
}

function normalizeQuestionType(raw: unknown): {
  type: QuestionType;
  warning?: string;
} {
  const cleaned = String(raw || 'single_choice')
    .trim()
    .toLowerCase()
    .replace(/[\s/-]+/g, '_');

  const aliases: Record<string, QuestionType> = {
    single: 'single_choice',
    single_choice: 'single_choice',
    mcq: 'single_choice',
    multiple_choice: 'single_choice',
    multi: 'multi_select',
    multi_select: 'multi_select',
    multiple_select: 'multi_select',
    checkbox: 'multi_select',
    true_false: 'true_false',
    boolean: 'true_false',
    tf: 'true_false',
    scenario: 'scenario',
    scenario_based: 'scenario',
    troubleshooting: 'troubleshooting',
    case_study: 'case_study',
    case: 'case_study',
    matching: 'matching',
    match: 'matching',
    ordering: 'ordering',
    order: 'ordering',
    sequence: 'ordering',
    drag_and_drop: 'ordering',
  };

  if (aliases[cleaned]) {
    return { type: aliases[cleaned] };
  }
  if (VALID_QUESTION_TYPES.has(cleaned as QuestionType)) {
    return { type: cleaned as QuestionType };
  }
  return {
    type: 'single_choice',
    warning: `Unsupported question type "${String(raw)}"; defaulted to single_choice.`,
  };
}

function normalizeDifficulty(raw: unknown): QuestionDifficulty {
  const s = String(raw || 'Medium').trim().toLowerCase();
  if (s === 'easy' || s === 'beginner' || s === 'foundational') return 'Easy';
  if (s === 'hard' || s === 'advanced' || s === 'expert') return 'Hard';
  return 'Medium';
}

function parseMaybeJson<T>(val: unknown): T | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'object') return val as T;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if ((trimmed.startsWith('[') && trimmed.endsWith(']')) || (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
      try {
        return JSON.parse(trimmed) as T;
      } catch {
        return null;
      }
    }
  }
  return null;
}

interface RawExtractedBundle {
  questions: Array<Record<string, unknown>>;
  materials: Array<Record<string, unknown>>;
  flashcards: Array<Record<string, unknown>>;
  detectedDomains: { name: string; weight?: number; topics: string[] }[];
  detectedObjectives: string[];
  rawTextForAi?: string;
}

// ---------------------------------------------------------------------------
// Format-Specific Parsers (All 7 Formats)
// ---------------------------------------------------------------------------
function extractFromJson(buffer: Buffer): RawExtractedBundle {
  const parsed = JSON.parse(buffer.toString('utf-8')) as unknown;
  const bundle: RawExtractedBundle = {
    questions: [],
    materials: [],
    flashcards: [],
    detectedDomains: [],
    detectedObjectives: [],
  };

  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        if ('front' in rec && 'back' in rec && !('questionText' in rec) && !('question' in rec)) {
          bundle.flashcards.push(rec);
        } else if ('content' in rec && 'title' in rec && !('questionText' in rec) && !('question' in rec)) {
          bundle.materials.push(rec);
        } else {
          bundle.questions.push(rec);
        }
      }
    }
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.questions)) bundle.questions.push(...(obj.questions as Record<string, unknown>[]));
    if (Array.isArray(obj.studyMaterials)) bundle.materials.push(...(obj.studyMaterials as Record<string, unknown>[]));
    if (Array.isArray(obj.materials)) bundle.materials.push(...(obj.materials as Record<string, unknown>[]));
    if (Array.isArray(obj.flashcards)) bundle.flashcards.push(...(obj.flashcards as Record<string, unknown>[]));
    if (Array.isArray(obj.domains)) {
      for (const d of obj.domains as Record<string, unknown>[]) {
        if (typeof d?.name === 'string') {
          bundle.detectedDomains.push({
            name: d.name,
            weight: typeof d.weight === 'number' ? d.weight : undefined,
            topics: Array.isArray(d.topics) ? d.topics.map(String) : [],
          });
        }
      }
    }
    if (Array.isArray(obj.objectives)) {
      bundle.detectedObjectives.push(...obj.objectives.map((o) => (typeof o === 'string' ? o : String((o as Record<string, unknown>).statement || ''))).filter(Boolean));
    }
    // Single question JSON object
    if (bundle.questions.length === 0 && ('questionText' in obj || 'question' in obj)) {
      bundle.questions.push(obj);
    }
  }
  return bundle;
}

function normalizeTabularRows(rows: Record<string, unknown>[]): RawExtractedBundle {
  const bundle: RawExtractedBundle = {
    questions: [],
    materials: [],
    flashcards: [],
    detectedDomains: [],
    detectedObjectives: [],
  };

  for (const row of rows) {
    // Lowercase key map for flexible column headers
    const lower: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      lower[k.trim().toLowerCase().replace(/[\s_-]+/g, '')] = v;
    }

    const qText = lower.questiontext || lower.question || lower.prompt || lower.stem;
    const front = lower.front || lower.term;
    const back = lower.back || lower.definition;
    const matTitle = lower.title || lower.materialtitle || lower.section;
    const matContent = lower.content || lower.body || lower.notes;

    if (qText && String(qText).trim()) {
      const options: QuestionOption[] = [];
      const parsedOpts = parseMaybeJson<QuestionOption[]>(lower.options);
      if (Array.isArray(parsedOpts)) {
        for (const o of parsedOpts) {
          if (o && typeof o === 'object' && 'text' in o) {
            options.push({ id: String(o.id || String.fromCharCode(65 + options.length)), text: String(o.text) });
          }
        }
      } else {
        for (const letter of ['A', 'B', 'C', 'D', 'E', 'F']) {
          const val = lower[`option${letter.toLowerCase()}`] ?? lower[letter.toLowerCase()];
          if (val !== undefined && String(val).trim()) {
            options.push({ id: letter, text: String(val).trim() });
          }
        }
      }

      // Matching pairs from column "matchingpairs" JSON or "left1=right1; left2=right2"
      let matchingPairs: MatchingPair[] | undefined;
      const rawPairs = lower.matchingpairs || lower.pairs;
      const jsonPairs = parseMaybeJson<MatchingPair[]>(rawPairs);
      if (Array.isArray(jsonPairs)) {
        matchingPairs = jsonPairs;
      } else if (typeof rawPairs === 'string' && rawPairs.includes('=')) {
        matchingPairs = rawPairs
          .split(/[;\n]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .map((entry, idx) => {
            const [leftText, rightText] = entry.split('=').map((x) => x.trim());
            return {
              leftId: `L${idx + 1}`,
              leftText: leftText || `Item ${idx + 1}`,
              rightId: `R${idx + 1}`,
              rightText: rightText || `Match ${idx + 1}`,
            };
          });
      }

      // Ordering items from column "orderingitems" JSON or "step1 | step2 | step3"
      let orderingItems: OrderingItem[] | undefined;
      const rawOrder = lower.orderingitems || lower.steps || lower.sequence;
      const jsonOrder = parseMaybeJson<OrderingItem[]>(rawOrder);
      if (Array.isArray(jsonOrder)) {
        orderingItems = jsonOrder;
      } else if (typeof rawOrder === 'string' && rawOrder.trim()) {
        orderingItems = rawOrder
          .split(/[|;\n]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .map((text, idx) => ({ id: `S${idx + 1}`, text }));
      }

      const rawAns = lower.correctanswer ?? lower.answer ?? lower.correct;
      let correctAnswer: string[] = [];
      const jsonAns = parseMaybeJson<string[]>(rawAns);
      if (Array.isArray(jsonAns)) {
        correctAnswer = jsonAns.map((a) => String(a).trim()).filter(Boolean);
      } else if (rawAns !== undefined && String(rawAns).trim()) {
        correctAnswer = String(rawAns)
          .split(/[,;|]/)
          .map((a) => a.trim())
          .filter(Boolean);
      }

      const optionExplanations: Record<string, string> = {};
      for (const letter of ['A', 'B', 'C', 'D', 'E', 'F']) {
        const expVal = lower[`explanation${letter.toLowerCase()}`] ?? lower[`option${letter.toLowerCase()}explanation`];
        if (expVal !== undefined && String(expVal).trim()) {
          optionExplanations[letter] = String(expVal).trim();
        }
      }

      bundle.questions.push({
        questionText: String(qText).trim(),
        questionType: lower.questiontype || lower.type || 'single_choice',
        domainId: lower.domainid || lower.domain || '',
        topicId: lower.topicid || lower.topic || 'General',
        subtopic: lower.subtopic ? String(lower.subtopic).trim() : undefined,
        caseContext: lower.casecontext || lower.scenario ? String(lower.casecontext || lower.scenario).trim() : undefined,
        difficulty: lower.difficulty || 'Medium',
        options,
        matchingPairs,
        orderingItems,
        correctAnswer,
        explanations: {
          correct: String(lower.explanation || lower.correctexplanation || lower.rationale || '').trim(),
          options: optionExplanations,
        },
        tags: typeof lower.tags === 'string'
          ? lower.tags.split(/[,;]/).map((t) => t.trim()).filter(Boolean)
          : [],
        references: lower.reference
          ? [{ title: String(lower.reference).trim(), section: lower.section ? String(lower.section).trim() : undefined }]
          : [],
        sourceSection: lower.section ? String(lower.section).trim() : undefined,
      });
    } else if (front && back) {
      bundle.flashcards.push({
        domainId: lower.domainid || lower.domain || '',
        topic: String(lower.topic || 'General').trim(),
        difficulty: lower.difficulty || 'Medium',
        front: String(front).trim(),
        back: String(back).trim(),
      });
    } else if (matTitle && matContent) {
      bundle.materials.push({
        domainId: lower.domainid || lower.domain || '',
        topic: String(lower.topic || matTitle).trim(),
        title: String(matTitle).trim(),
        materialType: lower.materialtype || 'study_guide',
        summary: String(lower.summary || String(matContent).slice(0, 220)).trim(),
        content: String(matContent).trim(),
        keyPoints: typeof lower.keypoints === 'string'
          ? lower.keypoints.split(/[;|]/).map((s) => s.trim()).filter(Boolean)
          : [],
      });
    }
  }

  return bundle;
}

function extractFromCsv(buffer: Buffer): { bundle: RawExtractedBundle; rowCount: number } {
  const text = buffer.toString('utf-8');
  const records = parseCsv(text, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  }) as Record<string, unknown>[];
  return {
    bundle: normalizeTabularRows(records),
    rowCount: records.length,
  };
}

function extractFromXlsx(buffer: Buffer): { bundle: RawExtractedBundle; rowCount: number } {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const merged: RawExtractedBundle = {
    questions: [],
    materials: [],
    flashcards: [],
    detectedDomains: [],
    detectedObjectives: [],
  };
  let rowCount = 0;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    rowCount += rows.length;
    const part = normalizeTabularRows(rows);
    merged.questions.push(...part.questions);
    merged.materials.push(...part.materials);
    merged.flashcards.push(...part.flashcards);
  }
  return { bundle: merged, rowCount };
}

/**
 * Deterministic Markdown / TXT / DOCX / PDF text parser that extracts:
 * - Domain headings & weightings (# Domain: Security (25%))
 * - Exam objectives (- Objective: ...)
 * - Q&A blocks (Q: / Question: / 1. ... A) ... Answer: ... Explanation: ...)
 * - Flashcards (Flashcard: Front: ... Back: ...)
 * - Study material sections from remaining prose
 */
function extractFromStructuredText(rawText: string, fileName: string): RawExtractedBundle {
  const text = rawText.replace(/\r\n/g, '\n').trim();
  const bundle: RawExtractedBundle = {
    questions: [],
    materials: [],
    flashcards: [],
    detectedDomains: [],
    detectedObjectives: [],
    rawTextForAi: text,
  };

  const lines = text.split('\n');
  let currentDomain = '';
  let currentTopic = 'General';
  let currentSectionTitle = fileName.replace(/\.[^.]+$/, '');
  const proseBuffer: string[] = [];

  const flushProseAsMaterial = () => {
    const joined = proseBuffer.join('\n').trim();
    proseBuffer.length = 0;
    if (joined.length >= 60) {
      const bullets = joined
        .split('\n')
        .filter((l) => /^[-*•]\s+/.test(l.trim()))
        .map((l) => l.replace(/^[-*•]\s+/, '').trim())
        .slice(0, 8);
      bundle.materials.push({
        domainId: currentDomain,
        topic: currentTopic,
        title: currentSectionTitle.slice(0, 200),
        materialType: 'study_guide',
        summary: joined.replace(/\s+/g, ' ').slice(0, 240),
        content: joined.slice(0, 25000),
        keyPoints: bullets.length > 0 ? bullets : [joined.slice(0, 160)],
        sourceSection: currentSectionTitle,
      });
    }
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();

    // Detect Markdown Headings for Domain / Topic / Section
    const h1Match = line.match(/^#\s+(.+)$/);
    const h2Match = line.match(/^##\s+(.+)$/);
    const domainHeaderMatch = line.match(/^(?:#+\s*)?Domain\s*(?:\d+)?\s*[:\-]\s*(.+)$/i);

    if (domainHeaderMatch || h1Match) {
      flushProseAsMaterial();
      const rawTitle = (domainHeaderMatch ? domainHeaderMatch[1] : h1Match![1]).trim();
      const weightMatch = rawTitle.match(/\((\d{1,2})%\)/);
      const cleanName = rawTitle.replace(/\(\d{1,2}%\)/, '').trim();
      currentDomain = cleanName;
      currentSectionTitle = cleanName;
      if (!bundle.detectedDomains.some((d) => d.name.toLowerCase() === cleanName.toLowerCase())) {
        bundle.detectedDomains.push({
          name: cleanName,
          weight: weightMatch ? parseInt(weightMatch[1], 10) : undefined,
          topics: [],
        });
      }
      i += 1;
      continue;
    }

    if (h2Match) {
      flushProseAsMaterial();
      const t = h2Match[1].trim();
      currentTopic = t;
      currentSectionTitle = t;
      const domObj = bundle.detectedDomains.find(
        (d) => d.name.toLowerCase() === currentDomain.toLowerCase(),
      );
      if (domObj && !domObj.topics.includes(t)) domObj.topics.push(t);
      i += 1;
      continue;
    }

    // Objective line
    const objMatch = line.match(/^(?:[-*•]\s*)?(?:Exam\s+)?Objective\s*[:\-]\s*(.+)$/i);
    if (objMatch) {
      bundle.detectedObjectives.push(objMatch[1].trim());
      i += 1;
      continue;
    }

    // Flashcard block: Front: ... / Back: ...
    const frontMatch = line.match(/^(?:Flashcard\s*\d*\s*[:\-]\s*)?Front\s*[:\-]\s*(.+)$/i);
    if (frontMatch) {
      const frontText = frontMatch[1].trim();
      let backText = '';
      if (i + 1 < lines.length) {
        const backMatch = lines[i + 1].trim().match(/^Back\s*[:\-]\s*(.+)$/i);
        if (backMatch) {
          backText = backMatch[1].trim();
          i += 1;
        }
      }
      if (frontText && backText) {
        bundle.flashcards.push({
          domainId: currentDomain,
          topic: currentTopic,
          difficulty: 'Medium',
          front: frontText,
          back: backText,
          sourceSection: currentSectionTitle,
        });
      }
      i += 1;
      continue;
    }

    // Question block: "Q:" / "Q1:" / "Question:" / "Question 1:"
    const qStartMatch = line.match(/^(?:Q(?:uestion)?\s*\d*\s*[:.)\-]\s+)(.+)$/i);
    if (qStartMatch) {
      flushProseAsMaterial();
      const qLines = [qStartMatch[1].trim()];
      const options: QuestionOption[] = [];
      const matchingPairs: MatchingPair[] = [];
      const orderingItems: OrderingItem[] = [];
      let correctAnswer: string[] = [];
      let explanation = '';
      let qType: string = 'single_choice';
      let difficulty: string = 'Medium';
      let qDomain = currentDomain;
      let qTopic = currentTopic;
      let caseContext = '';

      i += 1;
      while (i < lines.length) {
        const l = lines[i].trim();
        if (!l) {
          // Empty line ends question if we already captured an answer or options
          if (correctAnswer.length > 0) {
            i += 1;
            break;
          }
          i += 1;
          continue;
        }
        if (/^(?:Q(?:uestion)?\s*\d*\s*[:.)\-]\s+|#{1,3}\s+)/i.test(l)) {
          break;
        }

        const optMatch = l.match(/^([A-F])\s*[).:\-]\s+(.+)$/);
        const ansMatch = l.match(/^(?:Answer|Correct(?:\s+Answer)?)\s*[:\-]\s*(.+)$/i);
        const expMatch = l.match(/^(?:Explanation|Rationale)\s*[:\-]\s*(.+)$/i);
        const typeMatch = l.match(/^Type\s*[:\-]\s*(.+)$/i);
        const diffMatch = l.match(/^Difficulty\s*[:\-]\s*(.+)$/i);
        const domMatch = l.match(/^Domain\s*[:\-]\s*(.+)$/i);
        const topMatch = l.match(/^Topic\s*[:\-]\s*(.+)$/i);
        const caseMatch = l.match(/^(?:Case|Context|Scenario)\s*[:\-]\s*(.+)$/i);
        const pairMatch = l.match(/^Match\s*[:\-]\s*(.+?)\s*(?:=>|=|->)\s*(.+)$/i);
        const stepMatch = l.match(/^Step\s*(\d+)\s*[:.)\-]\s*(.+)$/i);

        if (optMatch) {
          options.push({ id: optMatch[1].toUpperCase(), text: optMatch[2].trim() });
        } else if (ansMatch) {
          correctAnswer = ansMatch[1]
            .split(/[,;|]/)
            .map((a) => a.trim())
            .filter(Boolean);
        } else if (expMatch) {
          explanation = expMatch[1].trim();
        } else if (typeMatch) {
          qType = typeMatch[1].trim();
        } else if (diffMatch) {
          difficulty = diffMatch[1].trim();
        } else if (domMatch) {
          qDomain = domMatch[1].trim();
        } else if (topMatch) {
          qTopic = topMatch[1].trim();
        } else if (caseMatch) {
          caseContext = caseMatch[1].trim();
        } else if (pairMatch) {
          const idx = matchingPairs.length + 1;
          matchingPairs.push({
            leftId: `L${idx}`,
            leftText: pairMatch[1].trim(),
            rightId: `R${idx}`,
            rightText: pairMatch[2].trim(),
          });
          qType = 'matching';
        } else if (stepMatch) {
          orderingItems.push({
            id: `S${stepMatch[1]}`,
            text: stepMatch[2].trim(),
          });
          qType = 'ordering';
        } else if (options.length === 0 && matchingPairs.length === 0 && orderingItems.length === 0) {
          qLines.push(l);
        } else if (explanation) {
          explanation += ` ${l}`;
        }
        i += 1;
      }

      if (matchingPairs.length > 0 && correctAnswer.length === 0) {
        correctAnswer = matchingPairs.map((p) => `${p.leftId}=${p.rightId}`);
      }
      if (orderingItems.length > 0 && correctAnswer.length === 0) {
        correctAnswer = orderingItems.map((o) => o.id);
      }

      bundle.questions.push({
        questionText: qLines.join(' ').trim(),
        questionType: qType,
        domainId: qDomain,
        topicId: qTopic,
        caseContext: caseContext || undefined,
        difficulty,
        options,
        matchingPairs: matchingPairs.length > 0 ? matchingPairs : undefined,
        orderingItems: orderingItems.length > 0 ? orderingItems : undefined,
        correctAnswer,
        explanations: {
          correct: explanation,
          options: {},
        },
        sourceSection: currentSectionTitle,
      });
      continue;
    }

    if (line.length > 0) {
      proseBuffer.push(lines[i]);
    }
    i += 1;
  }

  flushProseAsMaterial();
  return bundle;
}

async function extractFromSingleFile(
  file: UploadedFileInput,
  extension: string,
  sanitizedName: string,
): Promise<{
  bundle: RawExtractedBundle;
  pageCount?: number;
  rowCount?: number;
  extractedCharCount: number;
}> {
  if (extension === '.json') {
    const bundle = extractFromJson(file.buffer);
    return { bundle, extractedCharCount: file.buffer.length };
  }
  if (extension === '.csv') {
    const { bundle, rowCount } = extractFromCsv(file.buffer);
    return { bundle, rowCount, extractedCharCount: file.buffer.length };
  }
  if (extension === '.xlsx') {
    const { bundle, rowCount } = extractFromXlsx(file.buffer);
    return { bundle, rowCount, extractedCharCount: file.buffer.length };
  }
  if (extension === '.md' || extension === '.markdown' || extension === '.txt') {
    const text = file.buffer.toString('utf-8');
    return {
      bundle: extractFromStructuredText(text, sanitizedName),
      extractedCharCount: text.length,
    };
  }
  if (extension === '.docx') {
    const result = await mammoth.extractRawText({ buffer: file.buffer });
    const text = (result.value || '').trim();
    return {
      bundle: extractFromStructuredText(text, sanitizedName),
      extractedCharCount: text.length,
    };
  }
  if (extension === '.pdf') {
    const pdfData = new Uint8Array(file.buffer);
    const extracted = await extractText(pdfData, { mergePages: true });
    const text = Array.isArray(extracted.text) ? extracted.text.join('\n') : String(extracted.text || '');
    return {
      bundle: extractFromStructuredText(text, sanitizedName),
      pageCount: extracted.totalPages || 1,
      extractedCharCount: text.length,
    };
  }
  throw new Error(`Unsupported extension: ${extension}`);
}

// ---------------------------------------------------------------------------
// Candidate Normalization, Validation & Duplicate Detection
// ---------------------------------------------------------------------------
function normalizeAndValidateCandidates(params: {
  certification: Certification;
  rawQuestions: Array<Record<string, unknown>>;
  rawMaterials: Array<Record<string, unknown>>;
  rawFlashcards: Array<Record<string, unknown>>;
  existingQuestions: ExistingQuestionRef[];
  sourceDocumentId: string;
  sourceFileName: string;
  importJobId: string;
  sourceType: 'imported' | 'imported_ai_structured';
}): {
  questions: ImportCandidateQuestion[];
  materials: ImportCandidateMaterial[];
  flashcards: ImportCandidateFlashcard[];
} {
  const { certification, existingQuestions, sourceDocumentId, sourceFileName, importJobId, sourceType } =
    params;

  const existingByFp = new Map<string, ExistingQuestionRef>();
  for (const eq of existingQuestions) {
    if (eq.contentFingerprint) {
      existingByFp.set(eq.contentFingerprint, eq);
    }
  }
  const seenBatchFps = new Set<string>();

  const questions: ImportCandidateQuestion[] = params.rawQuestions.map((raw, idx) => {
    const issues: ImportValidationIssue[] = [];
    const { type: questionType, warning: typeWarn } = normalizeQuestionType(raw.questionType);
    if (typeWarn) issues.push({ severity: 'warning', field: 'questionType', message: typeWarn });

    const { domainId, warning: domWarn } = resolveDomainId(
      typeof raw.domainId === 'string' ? raw.domainId : undefined,
      certification,
    );
    if (domWarn) issues.push({ severity: 'warning', field: 'domainId', message: domWarn });

    const questionText = String(raw.questionText || '').trim().slice(0, 2900);
    if (questionText.length < 8) {
      issues.push({
        severity: 'error',
        field: 'questionText',
        message: 'Question stem must be at least 8 characters.',
      });
    }

    let options: QuestionOption[] = Array.isArray(raw.options)
      ? (raw.options as QuestionOption[])
          .filter((o) => o && typeof o === 'object' && String(o.text || '').trim().length > 0)
          .map((o, i) => ({
            id: String(o.id || String.fromCharCode(65 + i)).trim().toUpperCase(),
            text: String(o.text).trim(),
          }))
      : [];

    if (questionType === 'true_false' && options.length === 0) {
      options = [
        { id: 'T', text: 'True' },
        { id: 'F', text: 'False' },
      ];
    }

    const matchingPairs: MatchingPair[] | undefined = Array.isArray(raw.matchingPairs)
      ? (raw.matchingPairs as MatchingPair[]).map((p, i) => ({
          leftId: String(p.leftId || `L${i + 1}`).trim(),
          leftText: String(p.leftText || '').trim(),
          rightId: String(p.rightId || `R${i + 1}`).trim(),
          rightText: String(p.rightText || '').trim(),
        }))
      : undefined;

    const orderingItems: OrderingItem[] | undefined = Array.isArray(raw.orderingItems)
      ? (raw.orderingItems as OrderingItem[]).map((o, i) => ({
          id: String(o.id || `S${i + 1}`).trim(),
          text: String(o.text || '').trim(),
        }))
      : undefined;

    let correctAnswer: string[] = Array.isArray(raw.correctAnswer)
      ? (raw.correctAnswer as unknown[]).map((a) => String(a).trim()).filter(Boolean)
      : [];

    // Normalize true/false answers ("True" -> "T", "False" -> "F") if options use T/F
    if (questionType === 'true_false' && options.some((o) => o.id === 'T')) {
      correctAnswer = correctAnswer.map((a) => {
        const l = a.toLowerCase();
        if (l === 'true' || l === 't') return 'T';
        if (l === 'false' || l === 'f') return 'F';
        return a.toUpperCase();
      });
    }

    // Type-specific structural validation
    if (questionType === 'matching') {
      if (!matchingPairs || matchingPairs.length < 2) {
        issues.push({
          severity: 'error',
          field: 'matchingPairs',
          message: 'Matching questions require at least 2 left/right pairs.',
        });
      } else if (correctAnswer.length === 0) {
        correctAnswer = matchingPairs.map((p) => `${p.leftId}=${p.rightId}`);
      }
    } else if (questionType === 'ordering') {
      if (!orderingItems || orderingItems.length < 2) {
        issues.push({
          severity: 'error',
          field: 'orderingItems',
          message: 'Ordering questions require at least 2 sequence items.',
        });
      } else if (correctAnswer.length === 0) {
        correctAnswer = orderingItems.map((o) => o.id);
      }
    } else {
      if (options.length < 2) {
        issues.push({
          severity: 'error',
          field: 'options',
          message: `Question type "${questionType}" requires at least 2 answer options.`,
        });
      }
      if (correctAnswer.length === 0) {
        issues.push({
          severity: 'error',
          field: 'correctAnswer',
          message: 'Missing correct answer.',
        });
      } else {
        const optionIds = new Set(options.map((o) => o.id.toUpperCase()));
        const invalidAns = correctAnswer.filter((a) => !optionIds.has(a.toUpperCase()));
        if (invalidAns.length > 0 && options.length >= 2) {
          issues.push({
            severity: 'error',
            field: 'correctAnswer',
            message: `Correct answer "${invalidAns.join(', ')}" does not match any option ID (${[...optionIds].join(', ')}).`,
          });
        }
      }
      if (questionType === 'single_choice' && correctAnswer.length > 1) {
        issues.push({
          severity: 'warning',
          field: 'correctAnswer',
          message: 'Single-choice question has multiple correct answers; consider changing type to multi_select.',
        });
      }
    }

    const rawExps = (raw.explanations as { correct?: string; options?: Record<string, string> }) || {};
    const correctExp = String(rawExps.correct || '').trim();
    if (!correctExp) {
      issues.push({
        severity: 'warning',
        field: 'explanations',
        message: 'Missing explanation; learners benefit from a clear rationale.',
      });
    }

    const fingerprint = computeQuestionFingerprint({
      certificationId: certification.certificationId,
      questionType,
      questionText,
      options,
      matchingPairs,
      orderingItems,
    });

    // Duplicate detection against existing approved bank + intra-batch
    let duplicateOfQuestionId: string | undefined;
    let duplicateSimilarity: number | undefined;

    const exactExisting = existingByFp.get(fingerprint);
    if (exactExisting) {
      duplicateOfQuestionId = exactExisting.questionId;
      duplicateSimilarity = 1;
      issues.push({
        severity: 'warning',
        field: 'duplicate',
        message: `Exact duplicate of existing question (${exactExisting.questionId}).`,
      });
    } else {
      for (const eq of existingQuestions) {
        const sim = computeTextSimilarity(questionText, eq.questionText);
        if (sim >= 0.78) {
          duplicateOfQuestionId = eq.questionId;
          duplicateSimilarity = Number(sim.toFixed(2));
          issues.push({
            severity: 'warning',
            field: 'duplicate',
            message: `High similarity (${Math.round(sim * 100)}%) to existing question (${eq.questionId}).`,
          });
          break;
        }
      }
    }

    if (seenBatchFps.has(fingerprint)) {
      issues.push({
        severity: 'warning',
        field: 'duplicate',
        message: 'Duplicate of another question in this same upload batch.',
      });
    }
    seenBatchFps.add(fingerprint);

    const hasError = issues.some((iss) => iss.severity === 'error');

    return {
      candidateId: `cand_q_${idx + 1}_${crypto.randomBytes(3).toString('hex')}`,
      decision: hasError ? 'reject' : 'approve',
      duplicateResolution: duplicateOfQuestionId ? 'skip' : 'keep_separate',
      duplicateOfQuestionId,
      duplicateSimilarity,
      validationIssues: issues,
      data: {
        certificationId: certification.certificationId,
        domainId,
        topicId: String(raw.topicId || 'General').trim().slice(0, 150) || 'General',
        subtopic: raw.subtopic ? String(raw.subtopic).trim().slice(0, 150) : undefined,
        caseContext: raw.caseContext ? String(raw.caseContext).trim().slice(0, 3800) : undefined,
        questionText,
        options,
        matchingPairs,
        orderingItems,
        correctAnswer: questionType === 'matching' || questionType === 'ordering'
          ? correctAnswer
          : correctAnswer.map((a) => a.toUpperCase()),
        explanations: {
          correct: correctExp || 'Verified answer explanation pending admin review.',
          options: rawExps.options || {},
        },
        references: Array.isArray(raw.references)
          ? (raw.references as { title: string; section?: string; url?: string }[]).slice(0, 6)
          : [],
        difficulty: normalizeDifficulty(raw.difficulty),
        questionType,
        tags: Array.isArray(raw.tags) ? (raw.tags as string[]).map(String).slice(0, 10) : [],
        source: sourceType,
        contentFingerprint: fingerprint,
        provenance: {
          sourceDocumentId,
          sourceFileName,
          importJobId,
          sourceSection: typeof raw.sourceSection === 'string' ? raw.sourceSection : undefined,
        },
        status: 'published',
      },
    };
  });

  const materials: ImportCandidateMaterial[] = params.rawMaterials.map((raw, idx) => {
    const issues: ImportValidationIssue[] = [];
    const { domainId, warning: domWarn } = resolveDomainId(
      typeof raw.domainId === 'string' ? raw.domainId : undefined,
      certification,
    );
    if (domWarn) issues.push({ severity: 'warning', field: 'domainId', message: domWarn });

    const title = String(raw.title || `Study Section ${idx + 1}`).trim().slice(0, 220);
    const content = String(raw.content || '').trim().slice(0, 38000);
    if (content.length < 10) {
      issues.push({ severity: 'error', field: 'content', message: 'Study material content is too short.' });
    }
    const validMatTypes = new Set([
      'study_guide',
      'summary',
      'cheat_sheet',
      'reference_table',
      'case_brief',
      'objective_notes',
    ]);
    const matType = validMatTypes.has(String(raw.materialType))
      ? (String(raw.materialType) as ImportCandidateMaterial['data']['materialType'])
      : 'study_guide';

    return {
      candidateId: `cand_m_${idx + 1}_${crypto.randomBytes(3).toString('hex')}`,
      decision: issues.some((x) => x.severity === 'error') ? 'reject' : 'approve',
      validationIssues: issues,
      data: {
        certificationId: certification.certificationId,
        domainId,
        topic: String(raw.topic || title).trim().slice(0, 150),
        title,
        materialType: matType,
        summary: String(raw.summary || content.slice(0, 240)).trim().slice(0, 1000),
        content,
        keyPoints: Array.isArray(raw.keyPoints)
          ? (raw.keyPoints as unknown[]).map((k) => String(k).trim()).filter(Boolean).slice(0, 15)
          : [],
        source: sourceType,
        provenance: {
          sourceDocumentId,
          sourceFileName,
          importJobId,
          sourceSection: typeof raw.sourceSection === 'string' ? raw.sourceSection : undefined,
        },
        status: 'published',
      },
    };
  });

  const flashcards: ImportCandidateFlashcard[] = params.rawFlashcards.map((raw, idx) => {
    const issues: ImportValidationIssue[] = [];
    const { domainId, warning: domWarn } = resolveDomainId(
      typeof raw.domainId === 'string' ? raw.domainId : undefined,
      certification,
    );
    if (domWarn) issues.push({ severity: 'warning', field: 'domainId', message: domWarn });

    const front = String(raw.front || '').trim().slice(0, 1100);
    const back = String(raw.back || '').trim().slice(0, 1900);
    if (front.length < 2 || back.length < 2) {
      issues.push({ severity: 'error', field: 'front', message: 'Flashcard front and back are required.' });
    }

    return {
      candidateId: `cand_f_${idx + 1}_${crypto.randomBytes(3).toString('hex')}`,
      decision: issues.some((x) => x.severity === 'error') ? 'reject' : 'approve',
      validationIssues: issues,
      data: {
        certificationId: certification.certificationId,
        domainId,
        topic: String(raw.topic || 'General').trim().slice(0, 150),
        difficulty: normalizeDifficulty(raw.difficulty),
        front,
        back,
        source: sourceType,
        provenance: {
          sourceDocumentId,
          sourceFileName,
          importJobId,
          sourceSection: typeof raw.sourceSection === 'string' ? raw.sourceSection : undefined,
        },
        status: 'published',
      },
    };
  });

  return { questions, materials, flashcards };
}

// ---------------------------------------------------------------------------
// Main Pipeline Entrypoint & Retry Handler
// ---------------------------------------------------------------------------
export async function runDocumentImportPipeline(params: {
  adminUid: string;
  certification: Certification;
  files: UploadedFileInput[];
  useAiStructuring: boolean;
  existingQuestions: ExistingQuestionRef[];
  existingJobId?: string;
}): Promise<ImportJobRecord> {
  ensureDirs();
  const now = new Date().toISOString();
  const jobId = params.existingJobId || `imp_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;

  const steps: ImportStepEvent[] = [
    { status: 'uploaded', timestamp: now, detail: `Received ${params.files.length} file(s) for ${params.certification.name}.` },
  ];

  const documents: SourceDocumentRecord[] = [];
  const job: ImportJobRecord = {
    jobId,
    certificationId: params.certification.certificationId,
    certificationName: params.certification.name,
    status: 'uploaded',
    useAiStructuring: params.useAiStructuring,
    documents,
    steps,
    detectedDomains: [],
    detectedObjectives: [],
    candidateQuestions: [],
    candidateMaterials: [],
    candidateFlashcards: [],
    summary: {
      totalQuestions: 0,
      validQuestions: 0,
      errorQuestions: 0,
      duplicateQuestions: 0,
      totalMaterials: 0,
      totalFlashcards: 0,
    },
    aiRequestIds: [],
    createdBy: params.adminUid,
    createdAt: now,
    updatedAt: now,
  };

  const pushStep = (status: ImportJobStatus, detail: string) => {
    const ts = new Date().toISOString();
    job.status = status;
    job.updatedAt = ts;
    job.steps.push({ status, timestamp: ts, detail });
    upsertJob(job);
  };

  try {
    pushStep('queued', 'Validating file extensions, MIME types, sizes, and binary signatures.');

    // Validate and securely store raw files on server
    const validatedFiles: Array<{
      input: UploadedFileInput;
      doc: SourceDocumentRecord;
    }> = [];

    for (const file of params.files) {
      const { extension, sanitizedName, sha256 } = validateUploadedFile(file);
      const docId = `doc_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
      const storageKey = `${docId}${extension}`;
      const targetPath = assertSafeUploadPath(storageKey);
      fs.writeFileSync(targetPath, file.buffer);

      const doc: SourceDocumentRecord = {
        documentId: docId,
        certificationId: params.certification.certificationId,
        originalFileName: sanitizedName,
        storageKey,
        mimeType: file.mimeType || 'application/octet-stream',
        extension,
        sizeBytes: file.buffer.length,
        sha256,
        uploadedBy: params.adminUid,
        uploadedAt: new Date().toISOString(),
      };
      job.documents.push(doc);
      validatedFiles.push({ input: file, doc });
    }

    pushStep('extracting', `Extracting text, tables, and structured payloads from ${validatedFiles.length} file(s).`);

    const allCandidateQuestions: ImportCandidateQuestion[] = [];
    const allCandidateMaterials: ImportCandidateMaterial[] = [];
    const allCandidateFlashcards: ImportCandidateFlashcard[] = [];
    const extractedProseChunks: Array<{ doc: SourceDocumentRecord; text: string }> = [];

    for (const { input, doc } of validatedFiles) {
      const { bundle, pageCount, rowCount, extractedCharCount } = await extractFromSingleFile(
        input,
        doc.extension,
        doc.originalFileName,
      );
      doc.pageCount = pageCount;
      doc.rowCount = rowCount;
      doc.extractedCharCount = extractedCharCount;

      job.detectedDomains.push(...bundle.detectedDomains);
      job.detectedObjectives.push(...bundle.detectedObjectives);

      const normalized = normalizeAndValidateCandidates({
        certification: params.certification,
        rawQuestions: bundle.questions,
        rawMaterials: bundle.materials,
        rawFlashcards: bundle.flashcards,
        existingQuestions: params.existingQuestions,
        sourceDocumentId: doc.documentId,
        sourceFileName: doc.originalFileName,
        importJobId: jobId,
        sourceType: 'imported',
      });

      allCandidateQuestions.push(...normalized.questions);
      allCandidateMaterials.push(...normalized.materials);
      allCandidateFlashcards.push(...normalized.flashcards);

      if (bundle.rawTextForAi && bundle.rawTextForAi.length >= 120) {
        extractedProseChunks.push({ doc, text: bundle.rawTextForAi });
      }
    }

    pushStep(
      'parsing',
      `Deterministic parser extracted ${allCandidateQuestions.length} question(s), ${allCandidateMaterials.length} study material(s), and ${allCandidateFlashcards.length} flashcard(s).`,
    );

    // Optional AI structuring via centralized instrumented aiService
    if (params.useAiStructuring && extractedProseChunks.length > 0) {
      const domainSummary = params.certification.domains
        .map((d) => `${d.domainId}: ${d.name} (${d.weight}%)`)
        .join('; ');

      for (const chunk of extractedProseChunks.slice(0, 3)) {
        const excerpt = chunk.text.slice(0, 12000);
        const aiResult = await executeInstrumentedGeminiCall<{
          questions?: Array<Record<string, unknown>>;
          studyMaterials?: Array<Record<string, unknown>>;
          flashcards?: Array<Record<string, unknown>>;
        }>({
          templateKey: 'content_extraction',
          userId: params.adminUid,
          trigger: 'Admin Content Library Upload (AI Structuring Enabled)',
          certificationId: params.certification.certificationId,
          inputContextMetadata: {
            jobId,
            fileName: chunk.doc.originalFileName,
            extension: chunk.doc.extension,
            charCount: excerpt.length,
          },
          systemInstruction:
            'You are a technical certification content structuring engine. Extract accurate exam questions (supporting single_choice, multi_select, true_false, scenario, troubleshooting, case_study, matching, ordering), study summaries, and flashcards strictly grounded in the provided document text. Never fabricate external facts.',
          contents: `Certification: ${params.certification.name} (${params.certification.examCode})\nOfficial Domains: ${domainSummary}\nSource File: ${chunk.doc.originalFileName}\n\nExtract up to 8 high-quality normalized questions, up to 3 study materials, and up to 6 flashcards from this document excerpt:\n\n${excerpt}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    domainId: { type: Type.STRING },
                    topicId: { type: Type.STRING },
                    questionType: { type: Type.STRING },
                    difficulty: { type: Type.STRING },
                    questionText: { type: Type.STRING },
                    caseContext: { type: Type.STRING },
                    options: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: { id: { type: Type.STRING }, text: { type: Type.STRING } },
                        required: ['id', 'text'],
                      },
                    },
                    correctAnswer: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctExplanation: { type: Type.STRING },
                  },
                  required: ['domainId', 'topicId', 'questionType', 'difficulty', 'questionText', 'options', 'correctAnswer', 'correctExplanation'],
                },
              },
              studyMaterials: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    domainId: { type: Type.STRING },
                    topic: { type: Type.STRING },
                    title: { type: Type.STRING },
                    summary: { type: Type.STRING },
                    content: { type: Type.STRING },
                    keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['domainId', 'topic', 'title', 'summary', 'content', 'keyPoints'],
                },
              },
              flashcards: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    domainId: { type: Type.STRING },
                    topic: { type: Type.STRING },
                    difficulty: { type: Type.STRING },
                    front: { type: Type.STRING },
                    back: { type: Type.STRING },
                  },
                  required: ['domainId', 'topic', 'difficulty', 'front', 'back'],
                },
              },
            },
            required: ['questions', 'studyMaterials', 'flashcards'],
          },
          parseJson: true,
        });

        job.aiRequestIds.push(aiResult.requestId);

        const aiRawQuestions = (aiResult.data.questions || []).map((q) => ({
          ...q,
          explanations: {
            correct: String(q.correctExplanation || ''),
            options: {},
          },
        }));

        const aiNormalized = normalizeAndValidateCandidates({
          certification: params.certification,
          rawQuestions: aiRawQuestions,
          rawMaterials: aiResult.data.studyMaterials || [],
          rawFlashcards: aiResult.data.flashcards || [],
          existingQuestions: params.existingQuestions,
          sourceDocumentId: chunk.doc.documentId,
          sourceFileName: chunk.doc.originalFileName,
          importJobId: jobId,
          sourceType: 'imported_ai_structured',
        });

        allCandidateQuestions.push(...aiNormalized.questions);
        allCandidateMaterials.push(...aiNormalized.materials);
        allCandidateFlashcards.push(...aiNormalized.flashcards);
      }
    }

    pushStep('validating', 'Validating extracted records, checking schema rules, and detecting duplicates.');

    job.candidateQuestions = allCandidateQuestions;
    job.candidateMaterials = allCandidateMaterials;
    job.candidateFlashcards = allCandidateFlashcards;

    const errorQuestions = allCandidateQuestions.filter((c) =>
      c.validationIssues.some((i) => i.severity === 'error'),
    ).length;
    const duplicateQuestions = allCandidateQuestions.filter((c) => Boolean(c.duplicateOfQuestionId)).length;

    job.summary = {
      totalQuestions: allCandidateQuestions.length,
      validQuestions: allCandidateQuestions.length - errorQuestions,
      errorQuestions,
      duplicateQuestions,
      totalMaterials: allCandidateMaterials.length,
      totalFlashcards: allCandidateFlashcards.length,
    };

    pushStep(
      'awaiting_approval',
      `Ready for Admin review: ${job.summary.validQuestions}/${job.summary.totalQuestions} valid questions, ${job.summary.totalMaterials} study materials, ${job.summary.totalFlashcards} flashcards.`,
    );

    return job;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Document ingestion failed.';
    job.errorMessage = message;
    pushStep('failed', message);
    return job;
  }
}

export async function retryImportJob(params: {
  jobId: string;
  adminUid: string;
  certification: Certification;
  existingQuestions: ExistingQuestionRef[];
  useAiStructuring?: boolean;
}): Promise<ImportJobRecord> {
  const existing = getImportJobById(params.jobId);
  if (!existing) {
    throw new Error('Import job not found.');
  }
  if (existing.documents.length === 0) {
    throw new Error('No stored source files exist for this job to retry.');
  }

  const reloadedFiles: UploadedFileInput[] = existing.documents.map((doc) => {
    const fullPath = assertSafeUploadPath(doc.storageKey);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Stored source file "${doc.originalFileName}" is no longer available on disk.`);
    }
    return {
      originalName: doc.originalFileName,
      mimeType: doc.mimeType,
      buffer: fs.readFileSync(fullPath),
    };
  });

  return runDocumentImportPipeline({
    adminUid: params.adminUid,
    certification: params.certification,
    files: reloadedFiles,
    useAiStructuring: params.useAiStructuring ?? existing.useAiStructuring,
    existingQuestions: params.existingQuestions,
    existingJobId: existing.jobId,
  });
}
