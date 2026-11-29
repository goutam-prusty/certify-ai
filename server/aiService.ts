import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import type {
  AiAnalyticsSummary,
  AiErrorCategory,
  AiObservabilityConfig,
  AiOperationType,
  AiRequestLog,
  ExecutionMapEntry,
} from '../src/types/models.ts';

export const GEMINI_MODEL_NAME = 'gemini-4-hydrogen';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LOGS_FILE = path.join(DATA_DIR, 'ai-logs.json');
const CONFIG_FILE = path.join(DATA_DIR, 'ai-config.json');
const MAX_STORED_LOGS = 2000;

export interface PromptTemplateMeta {
  id: string;
  version: string;
  feature: string;
  operation: AiOperationType;
  outputUsage: string;
  savedToFirestore: string;
}

export const PROMPT_TEMPLATES: Record<string, PromptTemplateMeta> = {
  lesson_generation: {
    id: 'tpl_lesson_v2',
    version: '2.0.0',
    feature: 'AI Lesson Generator',
    operation: 'lesson_generation',
    outputUsage: 'Rendered in Today\'s Study Lesson Viewer with beginner/intermediate/advanced depth and 5 review questions.',
    savedToFirestore: 'Optionally cached in Firestore collection "lessons" (source: ai_generated).',
  },
  question_generation: {
    id: 'tpl_question_gen_v2',
    version: '2.0.0',
    feature: 'Practice & Admin Question Generator',
    operation: 'question_generation',
    outputUsage: 'Presented to learners as clearly labeled AI-Generated practice items or staged as Admin draft items.',
    savedToFirestore: 'Admin-created drafts may be saved to "questions" (status: draft); learner practice items are transient unless saved.',
  },
  diagnostic_question_generation: {
    id: 'tpl_diagnostic_gen_v1',
    version: '1.0.0',
    feature: 'Diagnostic Assessment Supplement',
    operation: 'diagnostic_question_generation',
    outputUsage: 'Supplements diagnostic assessments only when the verified Content Library has fewer items than needed.',
    savedToFirestore: 'Transient diagnostic items; responses saved in "assessments".',
  },
  answer_explanation: {
    id: 'tpl_answer_explain_v2',
    version: '2.0.0',
    feature: 'AI Answer & Concept Explainer',
    operation: 'answer_explanation',
    outputUsage: 'Displayed inline in Practice Review and Lesson Viewer (Simpler / Real Examples / Deep Breakdown).',
    savedToFirestore: 'Not saved to Firestore (ephemeral UI display).',
  },
  flashcard_generation: {
    id: 'tpl_flashcard_gen_v2',
    version: '2.0.0',
    feature: 'AI Flashcard Generator',
    operation: 'flashcard_generation',
    outputUsage: 'Converted into learner spaced-repetition flashcards on demand.',
    savedToFirestore: 'Saved by learner to Firestore collection "flashcards" with SM-2 schedule.',
  },
  study_plan_generation: {
    id: 'tpl_study_plan_v2',
    version: '2.0.0',
    feature: 'Adaptive Study Plan Coach',
    operation: 'study_plan_generation',
    outputUsage: 'Generates daily focus rationale, domain ordering, and study tips on Today\'s Study.',
    savedToFirestore: 'Focus rationale saved in learner "studySessions" document.',
  },
  ai_tutor: {
    id: 'tpl_ai_tutor_v2',
    version: '2.0.0',
    feature: 'AI Study Tutor Chat',
    operation: 'ai_tutor',
    outputUsage: 'Rendered as conversational tutor replies grounded in active lesson and approved study materials.',
    savedToFirestore: 'Not saved to Firestore (session-only conversation).',
  },
  readiness_recommendations: {
    id: 'tpl_readiness_summary_v2',
    version: '2.0.0',
    feature: 'Readiness Executive Coach',
    operation: 'readiness_recommendations',
    outputUsage: 'Displayed as an executive study summary and 3 action items on Readiness & Analytics.',
    savedToFirestore: 'Not saved to Firestore (computed on demand from deterministic readiness metrics).',
  },
  content_extraction: {
    id: 'tpl_content_extract_v1',
    version: '1.0.0',
    feature: 'Admin Content Library AI Structuring',
    operation: 'content_extraction',
    outputUsage: 'Extracts candidate questions, study materials, and flashcards from uploaded documents into Admin approval preview.',
    savedToFirestore: 'Staged in server import job (awaiting_approval); written to Firestore ONLY after explicit Admin approval.',
  },
};

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getDefaultConfig(): AiObservabilityConfig {
  return {
    storeRawPromptsAndOutputs: true,
    retentionDays: 30,
    redactPii: true,
    updatedAt: new Date().toISOString(),
  };
}

export function getAiConfig(): AiObservabilityConfig {
  ensureDataDir();
  if (!fs.existsSync(CONFIG_FILE)) {
    const def = getDefaultConfig();
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(def, null, 2), 'utf-8');
    return def;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) as Partial<AiObservabilityConfig>;
    return {
      storeRawPromptsAndOutputs:
        typeof parsed.storeRawPromptsAndOutputs === 'boolean'
          ? parsed.storeRawPromptsAndOutputs
          : true,
      retentionDays:
        typeof parsed.retentionDays === 'number' && parsed.retentionDays >= 1 && parsed.retentionDays <= 365
          ? parsed.retentionDays
          : 30,
      redactPii: typeof parsed.redactPii === 'boolean' ? parsed.redactPii : true,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      updatedBy: parsed.updatedBy,
    };
  } catch {
    return getDefaultConfig();
  }
}

function readAllLogs(): AiRequestLog[] {
  ensureDataDir();
  if (!fs.existsSync(LOGS_FILE)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(LOGS_FILE, 'utf-8'));
    return Array.isArray(raw) ? (raw as AiRequestLog[]) : [];
  } catch {
    return [];
  }
}

function writeAllLogs(logs: AiRequestLog[]): void {
  ensureDataDir();
  const bounded = logs.slice(-MAX_STORED_LOGS);
  fs.writeFileSync(LOGS_FILE, JSON.stringify(bounded, null, 2), 'utf-8');
}

export function applyRetentionPolicy(config: AiObservabilityConfig): { prunedRawCount: number } {
  const logs = readAllLogs();
  const cutoffMs = Date.now() - config.retentionDays * 24 * 60 * 60 * 1000;
  let prunedRawCount = 0;

  const updated = logs.map((log) => {
    const ts = new Date(log.timestamp).getTime();
    const expired = Number.isFinite(ts) && ts < cutoffMs;
    if ((expired || !config.storeRawPromptsAndOutputs) && log.rawContentStored) {
      prunedRawCount += 1;
      return {
        ...log,
        sanitizedPrompt: null,
        sanitizedOutput: null,
        rawContentStored: false,
      };
    }
    return log;
  });

  if (prunedRawCount > 0) {
    writeAllLogs(updated);
  }
  return { prunedRawCount };
}

export function updateAiConfig(
  patch: Partial<Pick<AiObservabilityConfig, 'storeRawPromptsAndOutputs' | 'retentionDays' | 'redactPii'>>,
  adminUid: string,
): { config: AiObservabilityConfig; prunedRawCount: number } {
  const current = getAiConfig();
  const next: AiObservabilityConfig = {
    storeRawPromptsAndOutputs:
      typeof patch.storeRawPromptsAndOutputs === 'boolean'
        ? patch.storeRawPromptsAndOutputs
        : current.storeRawPromptsAndOutputs,
    retentionDays:
      typeof patch.retentionDays === 'number'
        ? Math.min(365, Math.max(1, Math.round(patch.retentionDays)))
        : current.retentionDays,
    redactPii: typeof patch.redactPii === 'boolean' ? patch.redactPii : current.redactPii,
    updatedAt: new Date().toISOString(),
    updatedBy: adminUid,
  };
  ensureDataDir();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2), 'utf-8');
  const { prunedRawCount } = applyRetentionPolicy(next);
  return { config: next, prunedRawCount };
}

/**
 * Redacts secrets, credentials, bearer tokens, and (when enabled) PII before persisting logs.
 */
export function sanitizeForLog(raw: string, redactPii: boolean, maxLen = 8000): string {
  let clean = raw
    // API keys & bearer tokens (always redacted regardless of PII toggle)
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/sk-[0-9A-Za-z_-]{16,}/g, '[REDACTED_SECRET_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{12,}/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(
      /(api[_-]?key|password|passwd|secret|client_secret|private_key|access_token|id_token)\s*([:=])\s*["']?[^\s"',}\]]{4,}["']?/gi,
      '$1$2[REDACTED_SECRET]',
    );

  if (redactPii) {
    clean = clean
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
      .replace(/\b(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g, '[REDACTED_PHONE]')
      .replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED_SSN]');
  }

  if (clean.length > maxLen) {
    return `${clean.slice(0, maxLen)}\n...[truncated ${clean.length - maxLen} chars]`;
  }
  return clean;
}

export function classifyAiError(err: unknown): AiErrorCategory {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (msg.includes('api_key') || msg.includes('permission_denied') || msg.includes('401') || msg.includes('403')) {
    return 'auth';
  }
  if (msg.includes('quota') || msg.includes('resource_exhausted')) {
    return 'quota';
  }
  if (msg.includes('429') || msg.includes('rate limit') || msg.includes('too many requests')) {
    return 'rate_limit';
  }
  if (msg.includes('400') || msg.includes('invalid argument') || msg.includes('validation')) {
    return 'validation';
  }
  if (msg.includes('json') || msg.includes('unexpected token') || msg.includes('parse')) {
    return 'parse_error';
  }
  if (msg.includes('fetch') || msg.includes('enotfound') || msg.includes('timeout') || msg.includes('econn')) {
    return 'network';
  }
  if (msg.includes('500') || msg.includes('502') || msg.includes('503') || msg.includes('unavailable')) {
    return 'upstream_api';
  }
  return 'unknown';
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please configure your Gemini API key in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function estimateCostIfRatesConfigured(
  inputTokens: number | null,
  outputTokens: number | null,
): { estimatedCostUsd: number | null; costBasis: 'estimated_from_provider_tokens' | 'unavailable' } {
  const inRate = Number(process.env.GEMINI_INPUT_COST_PER_1M);
  const outRate = Number(process.env.GEMINI_OUTPUT_COST_PER_1M);
  if (
    inputTokens !== null &&
    outputTokens !== null &&
    Number.isFinite(inRate) &&
    Number.isFinite(outRate) &&
    inRate >= 0 &&
    outRate >= 0
  ) {
    const cost = (inputTokens / 1_000_000) * inRate + (outputTokens / 1_000_000) * outRate;
    return {
      estimatedCostUsd: Number(cost.toFixed(6)),
      costBasis: 'estimated_from_provider_tokens',
    };
  }
  return { estimatedCostUsd: null, costBasis: 'unavailable' };
}

export interface InstrumentedCallParams {
  templateKey: keyof typeof PROMPT_TEMPLATES;
  userId: string;
  trigger: string;
  certificationId?: string;
  inputContextMetadata: Record<string, unknown>;
  contents: string;
  systemInstruction: string;
  responseMimeType?: string;
  responseSchema?: unknown;
  parseJson?: boolean;
  maxRetries?: number;
}

export interface InstrumentedCallResult<T = string> {
  requestId: string;
  data: T;
  rawText: string;
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
    tokenSource: 'provider_reported' | 'unavailable';
    latencyMs: number;
  };
}

/**
 * Single centralized entry point for ALL Gemini API calls in CERTIFYAI.
 * Automatically records telemetry, latency, provider-reported tokens,
 * error categorization, and sanitized prompts/outputs per retention policy.
 */
export async function executeInstrumentedGeminiCall<T = unknown>(
  params: InstrumentedCallParams,
): Promise<InstrumentedCallResult<T>> {
  const template = PROMPT_TEMPLATES[params.templateKey] || {
    id: 'tpl_generic_v1',
    version: '1.0.0',
    feature: 'AI Service',
    operation: 'other' as AiOperationType,
    outputUsage: 'Returned to caller.',
    savedToFirestore: 'Not persisted.',
  };

  const requestId = `air_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const startedAt = Date.now();
  const maxRetries = params.maxRetries ?? 2;
  const config = getAiConfig();

  let retryCount = 0;
  let lastErr: unknown = null;
  let rawText = '';
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let totalTokens: number | null = null;
  let tokenSource: 'provider_reported' | 'unavailable' = 'unavailable';

  try {
    const ai = getGeminiClient();

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const generateConfig: Record<string, unknown> = {
          systemInstruction: params.systemInstruction,
        };
        if (params.responseMimeType) {
          generateConfig.responseMimeType = params.responseMimeType;
        }
        if (params.responseSchema) {
          generateConfig.responseSchema = params.responseSchema;
        }

        const response = await ai.models.generateContent({
          model: GEMINI_MODEL_NAME,
          contents: params.contents,
          config: generateConfig,
        });

        rawText = (response.text ?? '').trim();

        const um = response.usageMetadata as
          | {
              promptTokenCount?: number;
              candidatesTokenCount?: number;
              totalTokenCount?: number;
            }
          | undefined;

        if (um && (typeof um.promptTokenCount === 'number' || typeof um.totalTokenCount === 'number')) {
          inputTokens = typeof um.promptTokenCount === 'number' ? um.promptTokenCount : null;
          outputTokens = typeof um.candidatesTokenCount === 'number' ? um.candidatesTokenCount : null;
          totalTokens =
            typeof um.totalTokenCount === 'number'
              ? um.totalTokenCount
              : inputTokens !== null && outputTokens !== null
                ? inputTokens + outputTokens
                : null;
          tokenSource = 'provider_reported';
        }

        const parsedData = (params.parseJson ? JSON.parse(rawText || '{}') : rawText) as T;
        const latencyMs = Math.max(1, Date.now() - startedAt);
        const { estimatedCostUsd, costBasis } = estimateCostIfRatesConfigured(
          inputTokens,
          outputTokens,
        );

        const logEntry: AiRequestLog = {
          requestId,
          timestamp: new Date(startedAt).toISOString(),
          userId: params.userId,
          feature: template.feature,
          operation: template.operation,
          trigger: params.trigger,
          certificationId: params.certificationId,
          model: GEMINI_MODEL_NAME,
          promptTemplateId: template.id,
          promptTemplateVersion: template.version,
          inputContextMetadata: params.inputContextMetadata,
          sanitizedPrompt: config.storeRawPromptsAndOutputs
            ? sanitizeForLog(
                `[SYSTEM]\n${params.systemInstruction}\n\n[USER PROMPT]\n${params.contents}`,
                config.redactPii,
              )
            : null,
          sanitizedOutput: config.storeRawPromptsAndOutputs
            ? sanitizeForLog(rawText, config.redactPii)
            : null,
          rawContentStored: config.storeRawPromptsAndOutputs,
          outputUsage: template.outputUsage,
          savedToFirestore: template.savedToFirestore,
          inputTokens,
          outputTokens,
          totalTokens,
          tokenSource,
          latencyMs,
          status: 'success',
          errorCategory: 'none',
          retryCount,
          estimatedCostUsd,
          costBasis,
        };

        appendLog(logEntry, config);

        return {
          requestId,
          data: parsedData,
          rawText,
          usage: {
            inputTokens,
            outputTokens,
            totalTokens,
            tokenSource,
            latencyMs,
          },
        };
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const nonRetryable =
          msg.includes('API_KEY_INVALID') ||
          msg.includes('PERMISSION_DENIED') ||
          msg.includes('GEMINI_API_KEY is not configured') ||
          msg.includes('400');

        if (nonRetryable || attempt >= maxRetries) {
          throw err;
        }
        retryCount += 1;
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
      }
    }
    throw lastErr;
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const errorCategory = classifyAiError(err);
    const errMsg = sanitizeForLog(
      err instanceof Error ? err.message : String(err),
      config.redactPii,
      600,
    );

    const logEntry: AiRequestLog = {
      requestId,
      timestamp: new Date(startedAt).toISOString(),
      userId: params.userId,
      feature: template.feature,
      operation: template.operation,
      trigger: params.trigger,
      certificationId: params.certificationId,
      model: GEMINI_MODEL_NAME,
      promptTemplateId: template.id,
      promptTemplateVersion: template.version,
      inputContextMetadata: params.inputContextMetadata,
      sanitizedPrompt: config.storeRawPromptsAndOutputs
        ? sanitizeForLog(
            `[SYSTEM]\n${params.systemInstruction}\n\n[USER PROMPT]\n${params.contents}`,
            config.redactPii,
          )
        : null,
      sanitizedOutput: rawText && config.storeRawPromptsAndOutputs
        ? sanitizeForLog(rawText, config.redactPii)
        : null,
      rawContentStored: config.storeRawPromptsAndOutputs,
      outputUsage: template.outputUsage,
      savedToFirestore: 'Not saved (request failed).',
      inputTokens,
      outputTokens,
      totalTokens,
      tokenSource,
      latencyMs,
      status: 'error',
      errorCategory,
      errorMessage: errMsg,
      retryCount,
      estimatedCostUsd: null,
      costBasis: 'unavailable',
    };

    appendLog(logEntry, config);
    throw err;
  }
}

function appendLog(entry: AiRequestLog, config: AiObservabilityConfig): void {
  const logs = readAllLogs();
  logs.push(entry);
  writeAllLogs(logs);
  if (logs.length % 25 === 0) {
    applyRetentionPolicy(config);
  }
}

export interface AiLogFilters {
  operation?: string;
  feature?: string;
  status?: 'success' | 'error' | 'all';
  model?: string;
  fromDate?: string;
  toDate?: string;
  search?: string;
  limit?: number;
}

export function queryAiLogs(filters: AiLogFilters = {}): {
  logs: AiRequestLog[];
  summary: AiAnalyticsSummary;
} {
  const all = readAllLogs();
  const filtered = all
    .filter((log) => {
      if (filters.operation && filters.operation !== 'all' && log.operation !== filters.operation) {
        return false;
      }
      if (filters.feature && filters.feature !== 'all' && log.feature !== filters.feature) {
        return false;
      }
      if (filters.status && filters.status !== 'all' && log.status !== filters.status) {
        return false;
      }
      if (filters.model && filters.model !== 'all' && log.model !== filters.model) {
        return false;
      }
      if (filters.fromDate) {
        const fromMs = new Date(filters.fromDate).getTime();
        if (Number.isFinite(fromMs) && new Date(log.timestamp).getTime() < fromMs) return false;
      }
      if (filters.toDate) {
        const toMs = new Date(filters.toDate).getTime() + 86_400_000;
        if (Number.isFinite(toMs) && new Date(log.timestamp).getTime() > toMs) return false;
      }
      if (filters.search && filters.search.trim()) {
        const q = filters.search.toLowerCase().trim();
        const hay = [
          log.requestId,
          log.feature,
          log.operation,
          log.trigger,
          log.userId,
          log.certificationId || '',
          log.promptTemplateId,
          log.errorMessage || '',
          JSON.stringify(log.inputContextMetadata),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const totalRequests = filtered.length;
  const successfulRequests = filtered.filter((l) => l.status === 'success').length;
  const failedRequests = totalRequests - successfulRequests;
  const successRate = totalRequests > 0 ? Math.round((successfulRequests / totalRequests) * 100) : 100;
  const averageLatencyMs =
    totalRequests > 0
      ? Math.round(filtered.reduce((s, l) => s + l.latencyMs, 0) / totalRequests)
      : 0;

  let totalProviderReportedInputTokens = 0;
  let totalProviderReportedOutputTokens = 0;
  let totalProviderReportedTokens = 0;
  let requestsWithTokenData = 0;
  let costSum = 0;
  let hasAnyCost = false;

  const byFeatureMap = new Map<string, { count: number; failed: number }>();
  const byOpMap = new Map<AiOperationType, { count: number; failed: number }>();
  const byModelMap = new Map<string, { count: number; tokens: number }>();
  const byDateTokens = new Map<string, { inputTokens: number; outputTokens: number; requests: number }>();
  const byDateErrors = new Map<string, { errors: number; total: number }>();

  for (const log of filtered) {
    if (log.tokenSource === 'provider_reported') {
      requestsWithTokenData += 1;
      totalProviderReportedInputTokens += log.inputTokens ?? 0;
      totalProviderReportedOutputTokens += log.outputTokens ?? 0;
      totalProviderReportedTokens += log.totalTokens ?? (log.inputTokens ?? 0) + (log.outputTokens ?? 0);
    }
    if (log.costBasis === 'estimated_from_provider_tokens' && typeof log.estimatedCostUsd === 'number') {
      costSum += log.estimatedCostUsd;
      hasAnyCost = true;
    }

    const fEntry = byFeatureMap.get(log.feature) || { count: 0, failed: 0 };
    fEntry.count += 1;
    if (log.status === 'error') fEntry.failed += 1;
    byFeatureMap.set(log.feature, fEntry);

    const oEntry = byOpMap.get(log.operation) || { count: 0, failed: 0 };
    oEntry.count += 1;
    if (log.status === 'error') oEntry.failed += 1;
    byOpMap.set(log.operation, oEntry);

    const mEntry = byModelMap.get(log.model) || { count: 0, tokens: 0 };
    mEntry.count += 1;
    mEntry.tokens += log.totalTokens ?? 0;
    byModelMap.set(log.model, mEntry);

    const dateKey = log.timestamp.slice(0, 10);
    const dt = byDateTokens.get(dateKey) || { inputTokens: 0, outputTokens: 0, requests: 0 };
    dt.inputTokens += log.inputTokens ?? 0;
    dt.outputTokens += log.outputTokens ?? 0;
    dt.requests += 1;
    byDateTokens.set(dateKey, dt);

    const de = byDateErrors.get(dateKey) || { errors: 0, total: 0 };
    de.total += 1;
    if (log.status === 'error') de.errors += 1;
    byDateErrors.set(dateKey, de);
  }

  const summary: AiAnalyticsSummary = {
    totalRequests,
    successfulRequests,
    failedRequests,
    successRate,
    averageLatencyMs,
    totalProviderReportedInputTokens,
    totalProviderReportedOutputTokens,
    totalProviderReportedTokens,
    requestsWithTokenData,
    totalEstimatedCostUsd: hasAnyCost ? Number(costSum.toFixed(6)) : null,
    requestsByFeature: [...byFeatureMap.entries()]
      .map(([feature, v]) => ({ feature, ...v }))
      .sort((a, b) => b.count - a.count),
    requestsByOperation: [...byOpMap.entries()]
      .map(([operation, v]) => ({ operation, ...v }))
      .sort((a, b) => b.count - a.count),
    requestsByModel: [...byModelMap.entries()]
      .map(([model, v]) => ({ model, ...v }))
      .sort((a, b) => b.count - a.count),
    tokensOverTime: [...byDateTokens.entries()]
      .map(([date, v]) => ({ date, ...v }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    errorTrends: [...byDateErrors.entries()]
      .map(([date, v]) => ({ date, ...v }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };

  const limit = filters.limit && filters.limit > 0 ? Math.min(500, filters.limit) : 150;
  // In list view, omit large raw payloads (full sanitized payloads are fetched on demand via getAiLogById)
  const listLogs = filtered.slice(0, limit).map((l) => ({
    ...l,
    sanitizedPrompt: l.sanitizedPrompt ? `${l.sanitizedPrompt.slice(0, 180)}...` : null,
    sanitizedOutput: l.sanitizedOutput ? `${l.sanitizedOutput.slice(0, 180)}...` : null,
  }));

  return { logs: listLogs, summary };
}

export function getAiLogById(requestId: string): AiRequestLog | null {
  const all = readAllLogs();
  return all.find((l) => l.requestId === requestId) || null;
}

export function getExecutionMap(): ExecutionMapEntry[] {
  return [
    // --- LLM-Powered Features (Gemini) ---
    {
      id: 'llm_lesson_gen',
      name: 'Personalized Technical Lesson Generation',
      category: 'llm',
      featureArea: 'Today\'s Study & Lessons',
      backendService: 'server/aiService.ts → executeInstrumentedGeminiCall',
      endpointOrModule: 'POST /api/ai/lesson',
      operation: 'lesson_generation',
      model: GEMINI_MODEL_NAME,
      promptTemplateId: PROMPT_TEMPLATES.lesson_generation.id,
      dataSentToLlm: 'Certification name, exam code, domain name, topic, target difficulty, and optional approved Study Material excerpts.',
      dataReturned: 'Structured JSON lesson (beginner/intermediate/advanced explanations, real-world examples, exam traps, takeaways, 5 review questions).',
      storageLocation: 'Optionally cached in Firestore "lessons" (source: ai_generated); telemetry in data/ai-logs.json.',
      deterministicLogic: 'Zod input validation, auth check, rate limiting, and verified library material lookup happen deterministically before LLM call.',
    },
    {
      id: 'llm_question_gen',
      name: 'AI Practice & Draft Question Generation',
      category: 'llm',
      featureArea: 'Practice Bank & Admin Console',
      backendService: 'server/aiService.ts → executeInstrumentedGeminiCall',
      endpointOrModule: 'POST /api/ai/questions',
      operation: 'question_generation',
      model: GEMINI_MODEL_NAME,
      promptTemplateId: PROMPT_TEMPLATES.question_generation.id,
      dataSentToLlm: 'Certification, exam code, domain, topic, difficulty, question count, and optional approved Study Material context.',
      dataReturned: 'Structured JSON array of exam questions with options, correctAnswer, and per-option explanations.',
      storageLocation: 'Marked source: "ai_generated" (status: draft in Admin, transient in Learner Practice); clearly separated from verified library.',
      deterministicLogic: 'Schema validation, option ID normalization, canonical fingerprinting, and answer grading are 100% deterministic.',
    },
    {
      id: 'llm_diagnostic_gen',
      name: 'Diagnostic Supplemental Question Generation',
      category: 'llm',
      featureArea: 'Diagnostic Assessments',
      backendService: 'server/aiService.ts → executeInstrumentedGeminiCall',
      endpointOrModule: 'POST /api/ai/diagnostic-questions',
      operation: 'diagnostic_question_generation',
      model: GEMINI_MODEL_NAME,
      promptTemplateId: PROMPT_TEMPLATES.diagnostic_question_generation.id,
      dataSentToLlm: 'Certification metadata and under-represented domain names when verified library has fewer items than required.',
      dataReturned: 'Structured JSON supplemental diagnostic items.',
      storageLocation: 'Transient; learner assessment scores saved in Firestore "assessments".',
      deterministicLogic: 'Verified Content Library questions are always selected first via blueprint domain weightings; diagnostic scoring is 100% deterministic.',
    },
    {
      id: 'llm_answer_explain',
      name: 'On-Demand Answer & Concept Explanations',
      category: 'llm',
      featureArea: 'Practice & Lesson Review',
      backendService: 'server/aiService.ts → executeInstrumentedGeminiCall',
      endpointOrModule: 'POST /api/ai/explain',
      operation: 'answer_explanation',
      model: GEMINI_MODEL_NAME,
      promptTemplateId: PROMPT_TEMPLATES.answer_explanation.id,
      dataSentToLlm: 'Certification name, topic, explanation mode (simpler / examples / deep_question_breakdown), and sanitized context text.',
      dataReturned: 'Plain-text instructional breakdown.',
      storageLocation: 'Ephemeral UI response; request log recorded in data/ai-logs.json.',
      deterministicLogic: 'Static verified explanations stored on each question are displayed immediately without calling Gemini.',
    },
    {
      id: 'llm_flashcard_gen',
      name: 'AI Flashcard Deck Generation',
      category: 'llm',
      featureArea: 'Spaced Repetition Flashcards',
      backendService: 'server/aiService.ts → executeInstrumentedGeminiCall',
      endpointOrModule: 'POST /api/ai/flashcards',
      operation: 'flashcard_generation',
      model: GEMINI_MODEL_NAME,
      promptTemplateId: PROMPT_TEMPLATES.flashcard_generation.id,
      dataSentToLlm: 'Certification name, domain, topic, requested card count, and optional study material notes.',
      dataReturned: 'Structured JSON flashcards (front, back, difficulty).',
      storageLocation: 'Saved to learner Firestore "flashcards" with initial SM-2 review interval.',
      deterministicLogic: 'Approved Library Flashcards sync without AI; SM-2 spaced repetition scheduling is 100% deterministic.',
    },
    {
      id: 'llm_study_plan',
      name: 'Adaptive Study Plan Narrative & Tips',
      category: 'llm',
      featureArea: 'Today\'s Study & Dashboard',
      backendService: 'server/aiService.ts → executeInstrumentedGeminiCall',
      endpointOrModule: 'POST /api/ai/study-plan',
      operation: 'study_plan_generation',
      model: GEMINI_MODEL_NAME,
      promptTemplateId: PROMPT_TEMPLATES.study_plan_generation.id,
      dataSentToLlm: 'Certification name, deterministic domain accuracy metrics, days remaining, and daily study budget.',
      dataReturned: 'Focus domain rationale, ranked study order, and 3 actionable daily study tips.',
      storageLocation: 'Rationale stored on daily Firestore "studySessions" record.',
      deterministicLogic: 'Domain accuracy, weights, exam countdown days, and fallback plan generation run deterministically.',
    },
    {
      id: 'llm_tutor_chat',
      name: 'AI Certification Study Tutor',
      category: 'llm',
      featureArea: 'Lesson Tutor Panel',
      backendService: 'server/aiService.ts → executeInstrumentedGeminiCall',
      endpointOrModule: 'POST /api/ai/chat',
      operation: 'ai_tutor',
      model: GEMINI_MODEL_NAME,
      promptTemplateId: PROMPT_TEMPLATES.ai_tutor.id,
      dataSentToLlm: 'Lesson context, approved study material excerpts, and recent learner/instructor turns.',
      dataReturned: 'Focused technical guidance reply.',
      storageLocation: 'Session-only conversation; sanitized log persisted in data/ai-logs.json.',
      deterministicLogic: 'Message length bounds, turn limits (max 20), and PII redaction are enforced deterministically.',
    },
    {
      id: 'llm_readiness_summary',
      name: 'Readiness Executive Coach Narrative',
      category: 'llm',
      featureArea: 'Exam Readiness & Analytics',
      backendService: 'server/aiService.ts → executeInstrumentedGeminiCall',
      endpointOrModule: 'POST /api/ai/summary',
      operation: 'readiness_recommendations',
      model: GEMINI_MODEL_NAME,
      promptTemplateId: PROMPT_TEMPLATES.readiness_recommendations.id,
      dataSentToLlm: 'Pre-computed deterministic readiness score, confidence band, domain accuracies, and recent mock exam scores.',
      dataReturned: '3-sentence executive coaching summary and 3 specific action items.',
      storageLocation: 'Ephemeral UI coaching card; never alters the deterministic readiness score.',
      deterministicLogic: 'The actual Readiness Score, confidence tier, and booking eligibility are calculated strictly by src/lib/readinessEngine.ts.',
    },
    {
      id: 'llm_content_extraction',
      name: 'Document Content AI Structuring (Admin Opt-In)',
      category: 'llm',
      featureArea: 'Admin Content Library Import Engine',
      backendService: 'server/contentIngestion.ts → server/aiService.ts',
      endpointOrModule: 'POST /api/admin/content/upload (when useAiStructuring=true)',
      operation: 'content_extraction',
      model: GEMINI_MODEL_NAME,
      promptTemplateId: PROMPT_TEMPLATES.content_extraction.id,
      dataSentToLlm: 'Server-extracted text excerpts from admin-uploaded PDF/DOCX/MD/TXT files plus certification domain list.',
      dataReturned: 'Candidate questions, study materials, and flashcards tagged imported_ai_structured.',
      storageLocation: 'Held in server job queue (awaiting_approval) — NEVER written to learner Firestore collections until Admin approves.',
      deterministicLogic: 'File validation, magic-byte checks, text extraction, validation rules, and duplicate fingerprinting are 100% deterministic.',
    },

    // --- Deterministic Application Logic (Non-LLM) ---
    {
      id: 'det_answer_validation',
      name: 'Multi-Type Question Answer Validation (8 Types)',
      category: 'deterministic',
      featureArea: 'Practice, Assessments & Mock Exams',
      backendService: 'src/lib/questionEngine.ts + server.ts',
      endpointOrModule: 'validateQuestionAnswer() & POST /api/engine/mock-exam/submit',
      storageLocation: 'Results stored in Firestore "practiceAttempts", "assessments", and "examAttempts".',
      deterministicLogic: 'Exact set comparison for single/multi/true-false/scenario/troubleshooting/case-study, pair-set matching for matching, and exact sequence comparison for ordering. Zero LLM involvement.',
    },
    {
      id: 'det_mock_exam_timer',
      name: 'Tamper-Resistant Mock Exam Timer & Server Grading',
      category: 'deterministic',
      featureArea: 'Mock Exam Simulator',
      backendService: 'server.ts (HMAC-SHA256)',
      endpointOrModule: 'POST /api/engine/mock-exam/start & /submit',
      storageLocation: 'Stateless HMAC-signed session token; final attempt saved in Firestore "examAttempts".',
      deterministicLogic: 'Verifies session signature, user UID, exam ID, elapsed duration + 30s grace window, grades every question server-side, computes pass/fail and XP.',
    },
    {
      id: 'det_readiness_engine',
      name: 'Weighted Exam Readiness & Confidence Calculator',
      category: 'deterministic',
      featureArea: 'Readiness & Dashboard',
      backendService: 'src/lib/readinessEngine.ts + server.ts',
      endpointOrModule: 'calculateReadinessScore() & POST /api/engine/readiness/calculate',
      storageLocation: 'Snapshots persisted in Firestore "readinessHistory" and "enrollments".',
      deterministicLogic: 'Combines 50% domain-weighted accuracy, 30% recent mock exams, 10% study consistency, and 10% flashcard retention, damped by evidence volume.',
    },
    {
      id: 'det_question_selection',
      name: 'Blueprint-Weighted Verified Question Selection',
      category: 'deterministic',
      featureArea: 'Assessments, Practice & Dynamic Mock Exams',
      backendService: 'src/lib/questionEngine.ts',
      endpointOrModule: 'selectBlueprintWeightedQuestions()',
      storageLocation: 'Reads published items from Firestore "questions" & "examBlueprints".',
      deterministicLogic: 'Prioritizes approved curated/imported library items over AI-generated items and allocates question quotas proportionally to official exam domain weights.',
    },
    {
      id: 'det_spaced_repetition',
      name: 'SM-2 Spaced Repetition Scheduler',
      category: 'deterministic',
      featureArea: 'Flashcards',
      backendService: 'src/lib/spacedRepetition.ts',
      endpointOrModule: 'computeNextSm2Schedule()',
      storageLocation: 'Updates interval, easeFactor, repetitions, masteryStatus, nextReviewAt in Firestore "flashcards".',
      deterministicLogic: 'Pure mathematical SM-2 interval calculation from learner recall rating (Again / Hard / Good / Easy).',
    },
    {
      id: 'det_gamification',
      name: 'XP, Streaks, Achievements & Leaderboard',
      category: 'deterministic',
      featureArea: 'Gamification & Progress Tracking',
      backendService: 'src/services/firestoreService.ts',
      endpointOrModule: 'recordStudyActivityAndXP()',
      storageLocation: 'Firestore "users", "studyActivity", "achievements", "leaderboardEntries".',
      deterministicLogic: 'Deterministic calendar-day streak transitions, capped XP increments, milestone badge unlocking, and opt-in leaderboard sync.',
    },
    {
      id: 'det_file_validation_parsing',
      name: 'Document Validation, Magic-Byte Checks & Deterministic Parsing',
      category: 'deterministic',
      featureArea: 'Admin Content Library Ingestion',
      backendService: 'server/contentIngestion.ts',
      endpointOrModule: 'POST /api/admin/content/upload',
      storageLocation: 'Validated raw files in data/uploads/; job state in data/import-jobs.json.',
      deterministicLogic: 'Enforces extension allowlist, MIME allowlist, 10MB limit, magic-byte headers (%PDF-, PK zip, UTF-8/no NUL), path confinement, and native parsing for PDF/DOCX/XLSX/CSV/JSON/MD/TXT.',
    },
    {
      id: 'det_duplicate_detection',
      name: 'Canonical Fingerprinting & Duplicate Similarity Detection',
      category: 'deterministic',
      featureArea: 'Admin Content Library Validation',
      backendService: 'src/lib/questionEngine.ts + server/contentIngestion.ts',
      endpointOrModule: 'computeQuestionFingerprint() & computeTextSimilarity()',
      storageLocation: 'Fingerprint stored on Firestore "questions.contentFingerprint".',
      deterministicLogic: 'Dual FNV-1a 64-bit canonical hash + Jaccard token similarity (>= 0.78) detects exact and near duplicates without overwriting approved questions.',
    },
    {
      id: 'det_auth_rbac',
      name: 'Authentication, Token Verification & Admin RBAC',
      category: 'deterministic',
      featureArea: 'Platform Security & Governance',
      backendService: 'server.ts + firestore.rules',
      endpointOrModule: 'verifyFirebaseIdToken(), requireAuth, requireAdmin',
      storageLocation: 'Firebase Auth + Firestore "admins" + Security Rules.',
      deterministicLogic: 'Cryptographic RS256 signature verification against Google public certs, verified admin enforcement on server APIs and Firestore rules, and rate limiting.',
    },
  ];
}
