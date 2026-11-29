import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Type } from '@google/genai';
import multer from 'multer';
import { z } from 'zod';
import {
  executeInstrumentedGeminiCall,
  getAiConfig,
  getAiLogById,
  getExecutionMap,
  queryAiLogs,
  updateAiConfig,
} from './server/aiService.ts';
import {
  deleteImportJob,
  getImportJobById,
  listImportJobs,
  MAX_UPLOAD_BYTES,
  retryImportJob,
  runDocumentImportPipeline,
  updateImportJobStatus,
  type ExistingQuestionRef,
} from './server/contentIngestion.ts';
import { validateQuestionAnswer } from './src/lib/questionEngine.ts';
import { calculateReadinessScore } from './src/lib/readinessEngine.ts';
import type { Certification, DomainPerformance, QuestionType } from './src/types/models.ts';

const PORT = 3000;
const BOOTSTRAPPED_ADMIN_EMAIL = 'localprofit6919@gmail.com';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// Load Firebase projectId from firebase-applet-config.json
let FIREBASE_PROJECT_ID = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
  FIREBASE_PROJECT_ID = raw.projectId || '';
} catch {
  console.warn('firebase-applet-config.json not found at startup.');
}

// ---------------------------------------------------------------------------
// Cryptographic Firebase ID Token Verification (No Admin SDK IAM needed)
// ---------------------------------------------------------------------------
interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let googleCertCache: CertCache | null = null;

async function getGoogleCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (googleCertCache && googleCertCache.expiresAt > now) {
    return googleCertCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase verification certificates');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) : 3600;
  const certs = (await resp.json()) as Record<string, string>;
  googleCertCache = { certs, expiresAt: now + maxAgeSec * 1000 };
  return certs;
}

function base64UrlDecode(str: string): Buffer {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

interface VerifiedUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  isAdmin: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: VerifiedUser;
    }
  }
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedUser> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf-8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf-8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid token algorithm or key id');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < nowSec) {
    throw new Error('Token expired');
  }
  if (!payload.sub || payload.sub.length > 128) {
    throw new Error('Invalid subject');
  }
  if (FIREBASE_PROJECT_ID) {
    if (payload.aud !== FIREBASE_PROJECT_ID) {
      throw new Error('Invalid token audience');
    }
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
      throw new Error('Invalid token issuer');
    }
  }

  const certs = await getGoogleCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unknown signing key');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const isValid = verifier.verify(cert, base64UrlDecode(sigB64));
  if (!isValid) {
    throw new Error('Invalid token signature');
  }

  const emailVerified = Boolean(payload.email_verified);
  return {
    uid: payload.sub,
    email: payload.email,
    emailVerified,
    isAdmin: emailVerified && payload.email === BOOTSTRAPPED_ADMIN_EMAIL,
  };
}

async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const user = await verifyFirebaseIdToken(token);
    req.user = user;
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? `Unauthorized: ${err.message}` : 'Unauthorized',
    });
  }
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!req.user.isAdmin) {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
}

// ---------------------------------------------------------------------------
// Sliding-Window Rate Limiter (Per IP / User)
// ---------------------------------------------------------------------------
function createRateLimiter(windowMs: number, maxRequests: number) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.user?.uid || req.ip || 'anonymous';
    const now = Date.now();
    const timestamps = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (timestamps.length >= maxRequests) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait a moment before trying again.',
      });
      return;
    }
    timestamps.push(now);
    hits.set(key, timestamps);
    next();
  };
}

// ---------------------------------------------------------------------------
// Server-Side Mock Exam Timer Store (HMAC-Signed Tokens)
// ---------------------------------------------------------------------------
interface MockExamSessionPayload {
  uid: string;
  examId: string;
  certificationId: string;
  startedAtMs: number;
  expiresAtMs: number;
  durationMinutes: number;
}

function signSessionToken(payload: MockExamSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): MockExamSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as MockExamSessionPayload;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Express App Setup
// ---------------------------------------------------------------------------
const app = express();
app.use(express.json({ limit: '2mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 10,
  },
});

const generalApiLimiter = createRateLimiter(60_000, 120);
const aiApiLimiter = createRateLimiter(60_000, 25);

app.use('/api', generalApiLimiter);

// Health Check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 1. Contact Form Route (Public, Validated)
// ---------------------------------------------------------------------------
const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  topic: z.string().trim().min(2).max(120),
  message: z.string().trim().min(10).max(2000),
});

app.post('/api/contact', (req, res) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required fields with valid information.' });
    return;
  }
  const referenceId = `INQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  res.json({ ok: true, referenceId });
});

// ---------------------------------------------------------------------------
// 2. Centralized Instrumented Gemini AI Services (Authenticated + Rate Limited)
// ---------------------------------------------------------------------------
const lessonReqSchema = z.object({
  certificationId: z.string().max(128).optional(),
  certificationName: z.string().min(2).max(160),
  examCode: z.string().min(2).max(40),
  domainName: z.string().min(2).max(160),
  topic: z.string().min(2).max(160),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  studyMaterialContext: z.string().max(6000).optional(),
});

app.post('/api/ai/lesson', requireAuth, aiApiLimiter, async (req, res) => {
  const parsed = lessonReqSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid lesson generation request.' });
    return;
  }
  const {
    certificationId,
    certificationName,
    examCode,
    domainName,
    topic,
    difficulty,
    studyMaterialContext,
  } = parsed.data;
  const materialBlock = studyMaterialContext
    ? `\n\nApproved Certification Library Study Material (prioritize and ground explanations in this verified content):\n${studyMaterialContext}`
    : '';

  try {
    const result = await executeInstrumentedGeminiCall<Record<string, unknown>>({
      templateKey: 'lesson_generation',
      userId: req.user.uid,
      trigger: 'Learner requested AI lesson in Today\'s Study',
      certificationId,
      inputContextMetadata: {
        certificationName,
        examCode,
        domainName,
        topic,
        difficulty,
        hasStudyMaterialContext: Boolean(studyMaterialContext),
      },
      systemInstruction:
        'You are a principal cloud and AI technical certification educator. Output clear, technically accurate, structured educational JSON.',
      contents: `Create a rigorous, original technical study lesson for the certification "${certificationName}" (${examCode}), domain "${domainName}", topic "${topic}", calibrated at "${difficulty}" depth. Align with real official examination objectives without fabricating exam rules or copying copyrighted material. Include beginner, intermediate, and advanced explanations, key concepts, real-world engineering examples, practical scenarios, common exam traps, key takeaways, and exactly 5 original multiple-choice review questions.${materialBlock}`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          content: {
            type: Type.OBJECT,
            properties: {
              simpleExplanation: { type: Type.STRING },
              beginnerExplanation: { type: Type.STRING },
              intermediateExplanation: { type: Type.STRING },
              advancedExplanation: { type: Type.STRING },
              detailedTechnicalExplanation: { type: Type.STRING },
              importantConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
              realWorldExamples: { type: Type.ARRAY, items: { type: Type.STRING } },
              practicalScenarios: { type: Type.ARRAY, items: { type: Type.STRING } },
              commonExamTraps: { type: Type.ARRAY, items: { type: Type.STRING } },
              keyTakeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
              reviewQuestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctIndex: { type: Type.INTEGER },
                    explanation: { type: Type.STRING },
                  },
                  required: ['question', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: [
              'simpleExplanation',
              'beginnerExplanation',
              'intermediateExplanation',
              'advancedExplanation',
              'detailedTechnicalExplanation',
              'importantConcepts',
              'realWorldExamples',
              'practicalScenarios',
              'commonExamTraps',
              'keyTakeaways',
              'reviewQuestions',
            ],
          },
        },
        required: ['title', 'content'],
      },
      parseJson: true,
    });

    res.json({ ...result.data, aiRequestId: result.requestId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Lesson generation failed.';
    res.status(502).json({ error: msg });
  }
});

const questionsReqSchema = z.object({
  certificationId: z.string().min(1).max(128),
  certificationName: z.string().min(2).max(160),
  examCode: z.string().min(2).max(40),
  domainId: z.string().min(1).max(128),
  domainName: z.string().min(2).max(160),
  topic: z.string().min(2).max(160),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']),
  count: z.number().int().min(1).max(5),
  studyMaterialContext: z.string().max(4000).optional(),
});

app.post('/api/ai/questions', requireAuth, aiApiLimiter, async (req, res) => {
  const parsed = questionsReqSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid question generation request.' });
    return;
  }
  const {
    certificationId,
    certificationName,
    examCode,
    domainId,
    domainName,
    topic,
    difficulty,
    count,
    studyMaterialContext,
  } = parsed.data;

  const materialBlock = studyMaterialContext
    ? `\n\nReference Study Material:\n${studyMaterialContext}`
    : '';

  try {
    const result = await executeInstrumentedGeminiCall<{
      questions?: Array<{
        questionText: string;
        questionType: string;
        options: { id: string; text: string }[];
        correctAnswer: string[];
        correctExplanation: string;
        optionAExplanation: string;
        optionBExplanation: string;
        optionCExplanation: string;
        optionDExplanation: string;
        tags?: string[];
      }>;
    }>({
      templateKey: 'question_generation',
      userId: req.user.uid,
      trigger: req.user.isAdmin
        ? 'Admin/Learner requested AI practice question generation'
        : 'Learner requested AI practice question generation',
      certificationId,
      inputContextMetadata: {
        certificationName,
        examCode,
        domainId,
        domainName,
        topic,
        difficulty,
        count,
      },
      systemInstruction:
        'You are a technical certification exam item writer. Produce original, unambiguous scenario and conceptual questions with rigorous explanations.',
      contents: `Generate ${count} original, realistic technical certification exam questions for "${certificationName}" (${examCode}), domain "${domainName}", topic "${topic}", difficulty "${difficulty}". Each question must have 4 options with IDs "A", "B", "C", "D", a correctAnswer array (e.g. ["B"]), a detailed correct explanation, and a concise explanation for every option A, B, C, and D explaining why it is right or wrong. Do not copy copyrighted dumps.${materialBlock}`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                questionText: { type: Type.STRING },
                questionType: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      text: { type: Type.STRING },
                    },
                    required: ['id', 'text'],
                  },
                },
                correctAnswer: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctExplanation: { type: Type.STRING },
                optionAExplanation: { type: Type.STRING },
                optionBExplanation: { type: Type.STRING },
                optionCExplanation: { type: Type.STRING },
                optionDExplanation: { type: Type.STRING },
                tags: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                'questionText',
                'questionType',
                'options',
                'correctAnswer',
                'correctExplanation',
                'optionAExplanation',
                'optionBExplanation',
                'optionCExplanation',
                'optionDExplanation',
              ],
            },
          },
        },
        required: ['questions'],
      },
      parseJson: true,
    });

    const validTypes = new Set<QuestionType>([
      'single_choice',
      'multi_select',
      'true_false',
      'scenario',
      'troubleshooting',
      'case_study',
    ]);

    const normalized = (result.data.questions || []).map((q) => ({
      certificationId,
      domainId,
      topicId: topic,
      questionText: q.questionText.slice(0, 1900),
      options: q.options.slice(0, 6),
      correctAnswer: q.correctAnswer.slice(0, 4),
      explanations: {
        correct: q.correctExplanation,
        options: {
          A: q.optionAExplanation,
          B: q.optionBExplanation,
          C: q.optionCExplanation,
          D: q.optionDExplanation,
        },
      },
      difficulty,
      questionType: validTypes.has(q.questionType as QuestionType)
        ? (q.questionType as QuestionType)
        : 'scenario',
      tags: (q.tags || [topic]).slice(0, 6),
      source: 'ai_generated' as const,
      status: 'draft' as const,
    }));

    res.json({ questions: normalized, aiRequestId: result.requestId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Question generation failed.';
    res.status(502).json({ error: msg });
  }
});

app.post('/api/ai/diagnostic-questions', requireAuth, aiApiLimiter, async (req, res) => {
  const parsed = questionsReqSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid diagnostic question generation request.' });
    return;
  }
  const { certificationId, certificationName, examCode, domainId, domainName, topic, difficulty, count } =
    parsed.data;

  try {
    const result = await executeInstrumentedGeminiCall<{
      questions?: Array<{
        questionText: string;
        options: { id: string; text: string }[];
        correctAnswer: string[];
        correctExplanation: string;
      }>;
    }>({
      templateKey: 'diagnostic_question_generation',
      userId: req.user.uid,
      trigger: 'Diagnostic assessment requested supplemental questions for sparse domain',
      certificationId,
      inputContextMetadata: { certificationName, examCode, domainId, domainName, topic, difficulty, count },
      systemInstruction:
        'You are a certification assessment designer. Generate concise, diagnostic single-choice items that quickly measure conceptual mastery.',
      contents: `Generate ${count} diagnostic certification exam questions for "${certificationName}" (${examCode}), domain "${domainName}", topic "${topic}", difficulty "${difficulty}". Provide 4 options (A-D), correctAnswer array, and a crisp explanation.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                questionText: { type: Type.STRING },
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
              required: ['questionText', 'options', 'correctAnswer', 'correctExplanation'],
            },
          },
        },
        required: ['questions'],
      },
      parseJson: true,
    });

    const normalized = (result.data.questions || []).map((q) => ({
      certificationId,
      domainId,
      topicId: topic,
      questionText: q.questionText.slice(0, 1900),
      options: q.options.slice(0, 6),
      correctAnswer: q.correctAnswer.slice(0, 4),
      explanations: { correct: q.correctExplanation, options: {} },
      difficulty,
      questionType: 'single_choice' as const,
      source: 'ai_generated' as const,
      status: 'draft' as const,
    }));

    res.json({ questions: normalized, aiRequestId: result.requestId });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Diagnostic question generation failed.',
    });
  }
});

const explainReqSchema = z.object({
  certificationId: z.string().max(128).optional(),
  certificationName: z.string().min(2).max(160),
  topic: z.string().min(2).max(160),
  mode: z.enum(['simpler', 'examples', 'deep_question_breakdown']),
  contextText: z.string().min(5).max(3000),
});

app.post('/api/ai/explain', requireAuth, aiApiLimiter, async (req, res) => {
  const parsed = explainReqSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid explanation request.' });
    return;
  }
  const { certificationId, certificationName, topic, mode, contextText } = parsed.data;
  const promptByMode = {
    simpler: `Explain this ${certificationName} concept ("${topic}") in plain, intuitive language using a clear mental model and avoiding unnecessary jargon. Source context: ${contextText}`,
    examples: `Provide 3 concrete, production-grade engineering examples and architectural scenarios illustrating "${topic}" for the ${certificationName} exam. Source context: ${contextText}`,
    deep_question_breakdown: `Provide a step-by-step exam-day reasoning walkthrough for this ${certificationName} question about "${topic}", highlighting key words in the stem and why distractors fail. Context: ${contextText}`,
  };

  try {
    const result = await executeInstrumentedGeminiCall<string>({
      templateKey: 'answer_explanation',
      userId: req.user.uid,
      trigger: `Learner requested AI explanation (mode: ${mode})`,
      certificationId,
      inputContextMetadata: { certificationName, topic, mode, contextLength: contextText.length },
      systemInstruction:
        'You are a concise, authoritative technical certification instructor. Write crisp, well-structured plain text with clear paragraph breaks.',
      contents: promptByMode[mode],
      parseJson: false,
    });
    res.json({ explanation: result.data, aiRequestId: result.requestId });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Explanation failed.' });
  }
});

const flashcardsReqSchema = z.object({
  certificationId: z.string().max(128).optional(),
  certificationName: z.string().min(2).max(160),
  domainName: z.string().min(2).max(160),
  topic: z.string().min(2).max(160),
  count: z.number().int().min(1).max(8),
  studyMaterialContext: z.string().max(4000).optional(),
});

app.post('/api/ai/flashcards', requireAuth, aiApiLimiter, async (req, res) => {
  const parsed = flashcardsReqSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid flashcard generation request.' });
    return;
  }
  const { certificationId, certificationName, domainName, topic, count, studyMaterialContext } =
    parsed.data;
  const materialBlock = studyMaterialContext
    ? `\n\nReference Study Material:\n${studyMaterialContext}`
    : '';

  try {
    const result = await executeInstrumentedGeminiCall<{
      flashcards?: Array<{ front: string; back: string; difficulty: string }>;
    }>({
      templateKey: 'flashcard_generation',
      userId: req.user.uid,
      trigger: 'Learner requested AI flashcards',
      certificationId,
      inputContextMetadata: { certificationName, domainName, topic, count },
      systemInstruction:
        'You are a cognitive learning specialist creating atomic spaced-repetition flashcards for technical certifications.',
      contents: `Generate ${count} high-retention spaced-repetition flashcards for "${certificationName}", domain "${domainName}", topic "${topic}". Each front should test an atomic exam-relevant distinction or troubleshooting rule; each back should provide the crisp answer plus a 1-2 sentence technical rationale.${materialBlock}`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          flashcards: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                front: { type: Type.STRING },
                back: { type: Type.STRING },
                difficulty: { type: Type.STRING },
              },
              required: ['front', 'back', 'difficulty'],
            },
          },
        },
        required: ['flashcards'],
      },
      parseJson: true,
    });

    const flashcards = (result.data.flashcards || []).map((f) => ({
      front: f.front.slice(0, 1000),
      back: f.back.slice(0, 1800),
      difficulty: (['Easy', 'Medium', 'Hard'].includes(f.difficulty)
        ? f.difficulty
        : 'Medium') as 'Easy' | 'Medium' | 'Hard',
    }));
    res.json({ flashcards, aiRequestId: result.requestId });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Flashcard generation failed.' });
  }
});

const studyPlanReqSchema = z.object({
  certificationId: z.string().max(128).optional(),
  certificationName: z.string().min(2).max(160),
  examCode: z.string().min(2).max(40),
  domainScores: z.array(
    z.object({
      domainId: z.string(),
      domainName: z.string(),
      weight: z.number(),
      accuracy: z.number(),
      attempted: z.number(),
      correct: z.number(),
    }),
  ),
  daysRemaining: z.number().min(0).max(365),
  dailyMinutes: z.number().min(5).max(300),
});

app.post('/api/ai/study-plan', requireAuth, aiApiLimiter, async (req, res) => {
  const parsed = studyPlanReqSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid study plan request.' });
    return;
  }
  const { certificationId, certificationName, examCode, domainScores, daysRemaining, dailyMinutes } =
    parsed.data;
  try {
    const result = await executeInstrumentedGeminiCall<Record<string, unknown>>({
      templateKey: 'study_plan_generation',
      userId: req.user.uid,
      trigger: 'Learner requested adaptive daily study plan coaching',
      certificationId,
      inputContextMetadata: {
        certificationName,
        examCode,
        domainCount: domainScores.length,
        daysRemaining,
        dailyMinutes,
      },
      systemInstruction:
        'You are an adaptive certification coach prioritizing high-weight, low-accuracy domains.',
      contents: `Analyze this learner's performance for ${certificationName} (${examCode}). Days until exam: ${daysRemaining}. Daily budget: ${dailyMinutes} min. Domain metrics: ${JSON.stringify(
        domainScores,
      )}. Identify the highest-leverage focus domain, write a concise 2-sentence rationale explaining why they should study it today, rank all domains in recommended study order, and give 3 actionable daily study tips.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          focusDomainName: { type: Type.STRING },
          rationale: { type: Type.STRING },
          recommendedOrder: { type: Type.ARRAY, items: { type: Type.STRING } },
          dailyTips: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['focusDomainName', 'rationale', 'recommendedOrder', 'dailyTips'],
      },
      parseJson: true,
    });
    res.json({ ...result.data, aiRequestId: result.requestId });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Study plan generation failed.' });
  }
});

const chatReqSchema = z.object({
  certificationId: z.string().max(128).optional(),
  certificationName: z.string().min(2).max(160),
  topic: z.string().min(2).max(160),
  lessonContext: z.string().max(6000),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().min(1).max(1500),
      }),
    )
    .min(1)
    .max(20),
});

app.post('/api/ai/chat', requireAuth, aiApiLimiter, async (req, res) => {
  const parsed = chatReqSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid chat request.' });
    return;
  }
  const { certificationId, certificationName, topic, lessonContext, messages } = parsed.data;
  try {
    const transcript = messages
      .map((m) => `${m.role === 'user' ? 'Learner' : 'Instructor'}: ${m.text}`)
      .join('\n\n');
    const result = await executeInstrumentedGeminiCall<string>({
      templateKey: 'ai_tutor',
      userId: req.user.uid,
      trigger: 'Learner sent message in AI Study Tutor chat',
      certificationId,
      inputContextMetadata: {
        certificationName,
        topic,
        messageCount: messages.length,
        contextLength: lessonContext.length,
      },
      systemInstruction:
        'You are a patient, deeply technical certification tutor. Keep answers focused, practical, and aligned with official exam concepts and any provided approved study materials.',
      contents: `Lesson & Approved Library Context (${certificationName} — ${topic}):\n${lessonContext}\n\nConversation:\n${transcript}\n\nRespond directly to the learner's latest question with clear, accurate technical guidance.`,
      parseJson: false,
    });
    res.json({ reply: result.data, aiRequestId: result.requestId });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Tutor chat failed.' });
  }
});

const summaryReqSchema = z.object({
  certificationId: z.string().max(128).optional(),
  certificationName: z.string().min(2).max(160),
  readinessScore: z.number().min(0).max(100),
  confidence: z.string().min(2).max(40),
  domainScores: z.array(
    z.object({
      domainId: z.string(),
      domainName: z.string(),
      weight: z.number(),
      accuracy: z.number(),
      attempted: z.number(),
      correct: z.number(),
    }),
  ),
  recentMockScores: z.array(z.number()),
});

app.post('/api/ai/summary', requireAuth, aiApiLimiter, async (req, res) => {
  const parsed = summaryReqSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid summary request.' });
    return;
  }
  const {
    certificationId,
    certificationName,
    readinessScore,
    confidence,
    domainScores,
    recentMockScores,
  } = parsed.data;
  try {
    const result = await executeInstrumentedGeminiCall<Record<string, unknown>>({
      templateKey: 'readiness_recommendations',
      userId: req.user.uid,
      trigger: 'Learner requested AI Readiness Executive Summary',
      certificationId,
      inputContextMetadata: {
        certificationName,
        readinessScore,
        confidence,
        domainCount: domainScores.length,
        recentMockCount: recentMockScores.length,
      },
      systemInstruction:
        'You are a data-driven exam readiness advisor. Be honest about gaps and evidence quality.',
      contents: `Write an executive study summary for a learner preparing for ${certificationName}. Current Readiness: ${readinessScore}% (Confidence: ${confidence}). Domain Scores: ${JSON.stringify(
        domainScores,
      )}. Recent Mock Exam Scores: ${JSON.stringify(
        recentMockScores,
      )}. Do not claim a guaranteed pass probability. Provide a concise 3-sentence summary and 3 specific next action items.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          actionItems: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['summary', 'actionItems'],
      },
      parseJson: true,
    });
    res.json({ ...result.data, aiRequestId: result.requestId });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Summary generation failed.' });
  }
});

// ---------------------------------------------------------------------------
// 3. Server-Side Validated Engine Routes (Mock Exam Timer, Multi-Type Grading, Readiness)
// ---------------------------------------------------------------------------
const startMockSchema = z.object({
  examId: z.string().min(1).max(128),
  certificationId: z.string().min(1).max(128),
  durationMinutes: z.number().min(5).max(360),
});

app.post('/api/engine/mock-exam/start', requireAuth, (req, res) => {
  const parsed = startMockSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid mock exam start request.' });
    return;
  }
  const { examId, certificationId, durationMinutes } = parsed.data;
  const startedAtMs = Date.now();
  const expiresAtMs = startedAtMs + durationMinutes * 60 * 1000;
  const sessionToken = signSessionToken({
    uid: req.user.uid,
    examId,
    certificationId,
    startedAtMs,
    expiresAtMs,
    durationMinutes,
  });

  res.json({
    sessionToken,
    startedAt: new Date(startedAtMs).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
    durationMinutes,
  });
});

const submitMockSchema = z.object({
  sessionToken: z.string().min(10),
  examId: z.string().min(1).max(128),
  certificationId: z.string().min(1).max(128),
  passingThreshold: z.number().min(40).max(99),
  domains: z.array(
    z.object({
      domainId: z.string(),
      name: z.string(),
      weight: z.number(),
    }),
  ),
  questions: z.array(
    z.object({
      questionId: z.string(),
      domainId: z.string(),
      questionType: z
        .enum([
          'single_choice',
          'multi_select',
          'true_false',
          'scenario',
          'troubleshooting',
          'case_study',
          'matching',
          'ordering',
        ])
        .optional(),
      correctAnswer: z.array(z.string()),
    }),
  ),
  answers: z.record(z.string(), z.array(z.string())),
});

app.post('/api/engine/mock-exam/submit', requireAuth, (req, res) => {
  const parsed = submitMockSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid mock exam submission.' });
    return;
  }
  const { sessionToken, examId, passingThreshold, domains, questions, answers } = parsed.data;

  const session = verifySessionToken(sessionToken);
  if (!session || session.uid !== req.user.uid || session.examId !== examId) {
    res.status(403).json({ error: 'Invalid or tampered exam session token.' });
    return;
  }

  const nowMs = Date.now();
  const graceWindowMs = 30_000;
  const timedOut = nowMs > session.expiresAtMs + graceWindowMs;
  const maxAllowedSeconds = session.durationMinutes * 60;
  const timeSpentSeconds = Math.min(
    maxAllowedSeconds,
    Math.max(1, Math.round((nowMs - session.startedAtMs) / 1000)),
  );

  // Deterministic multi-type server-side grading (all 8 question types)
  let correctCount = 0;
  const domainBuckets: Record<string, { attempted: number; correct: number }> = {};

  for (const q of questions) {
    if (!domainBuckets[q.domainId]) {
      domainBuckets[q.domainId] = { attempted: 0, correct: 0 };
    }
    domainBuckets[q.domainId].attempted += 1;

    const isCorrect = validateQuestionAnswer(
      {
        questionType: (q.questionType || 'single_choice') as QuestionType,
        correctAnswer: q.correctAnswer,
      },
      answers[q.questionId] || [],
    );

    if (isCorrect) {
      correctCount += 1;
      domainBuckets[q.domainId].correct += 1;
    }
  }

  const totalCount = Math.max(1, questions.length);
  const score = Math.round((correctCount / totalCount) * 100);
  const passed = score >= passingThreshold;

  const domainScores: Record<string, DomainPerformance> = {};
  for (const d of domains) {
    const b = domainBuckets[d.domainId] || { attempted: 0, correct: 0 };
    domainScores[d.domainId] = {
      domainId: d.domainId,
      domainName: d.name,
      weight: d.weight,
      attempted: b.attempted,
      correct: b.correct,
      accuracy: b.attempted > 0 ? Math.round((b.correct / b.attempted) * 100) : 0,
    };
  }

  const xpEarned = Math.min(500, 120 + correctCount * 10 + (passed ? 80 : 0));

  res.json({
    score,
    passed,
    correctCount,
    totalCount,
    timeSpentSeconds,
    timedOut,
    domainScores,
    xpEarned,
    startedAt: new Date(session.startedAtMs).toISOString(),
  });
});

app.post('/api/engine/readiness/calculate', requireAuth, (req, res) => {
  try {
    const { certification, domainScores, practiceAttempts, examAttempts, flashcards } = req.body;
    if (!certification || !certification.certificationId) {
      res.status(400).json({ error: 'Certification payload is required.' });
      return;
    }
    const result = calculateReadinessScore({
      certification,
      domainScores: domainScores || {},
      practiceAttempts: Array.isArray(practiceAttempts) ? practiceAttempts : [],
      examAttempts: Array.isArray(examAttempts) ? examAttempts : [],
      flashcards: Array.isArray(flashcards) ? flashcards : [],
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to compute readiness score.',
    });
  }
});

// ---------------------------------------------------------------------------
// 4. Admin Content Library & Document Import Engine (Strictly Admin-Only)
// ---------------------------------------------------------------------------
app.post(
  '/api/admin/content/upload',
  requireAuth,
  requireAdmin,
  (req, res, next) => {
    upload.array('files', 10)(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'File upload failed.';
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        res.status(400).json({ error: 'Please upload at least one source document.' });
        return;
      }

      const certRaw = typeof req.body.certification === 'string' ? req.body.certification : '';
      if (!certRaw) {
        res.status(400).json({ error: 'Target certification metadata is required.' });
        return;
      }
      const certification = JSON.parse(certRaw) as Certification;
      if (!certification?.certificationId || !certification?.name) {
        res.status(400).json({ error: 'Invalid certification metadata.' });
        return;
      }

      let existingQuestions: ExistingQuestionRef[] = [];
      if (typeof req.body.existingQuestions === 'string' && req.body.existingQuestions.trim()) {
        const parsed = JSON.parse(req.body.existingQuestions);
        if (Array.isArray(parsed)) {
          existingQuestions = parsed.slice(0, 2000);
        }
      }

      const useAiStructuring = req.body.useAiStructuring === 'true' || req.body.useAiStructuring === true;

      const job = await runDocumentImportPipeline({
        adminUid: req.user!.uid,
        certification,
        files: files.map((f) => ({
          originalName: f.originalname,
          mimeType: f.mimetype,
          buffer: f.buffer,
        })),
        useAiStructuring,
        existingQuestions,
      });

      res.status(job.status === 'failed' ? 422 : 200).json({ job });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Document upload processing failed.',
      });
    }
  },
);

app.get('/api/admin/content/jobs', requireAuth, requireAdmin, (_req, res) => {
  res.json({ jobs: listImportJobs() });
});

app.get('/api/admin/content/jobs/:jobId', requireAuth, requireAdmin, (req, res) => {
  const job = getImportJobById(String(req.params.jobId));
  if (!job) {
    res.status(404).json({ error: 'Import job not found.' });
    return;
  }
  res.json({ job });
});

app.post('/api/admin/content/jobs/:jobId/retry', requireAuth, requireAdmin, async (req, res) => {
  try {
    const certification = req.body?.certification as Certification | undefined;
    if (!certification?.certificationId) {
      res.status(400).json({ error: 'Certification metadata is required to retry.' });
      return;
    }
    const existingQuestions = Array.isArray(req.body?.existingQuestions)
      ? (req.body.existingQuestions as ExistingQuestionRef[]).slice(0, 2000)
      : [];
    const job = await retryImportJob({
      jobId: String(req.params.jobId),
      adminUid: req.user!.uid,
      certification,
      existingQuestions,
      useAiStructuring:
        typeof req.body?.useAiStructuring === 'boolean' ? req.body.useAiStructuring : undefined,
    });
    res.json({ job });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Retry failed.' });
  }
});

const jobStatusPatchSchema = z.object({
  status: z.enum(['importing', 'completed', 'failed', 'awaiting_approval']),
  detail: z.string().min(2).max(500),
  contentVersionId: z.string().max(128).optional(),
  errorMessage: z.string().max(600).optional(),
});

app.patch('/api/admin/content/jobs/:jobId/status', requireAuth, requireAdmin, (req, res) => {
  const parsed = jobStatusPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status update payload.' });
    return;
  }
  const updated = updateImportJobStatus(
    String(req.params.jobId),
    parsed.data.status,
    parsed.data.detail,
    {
      contentVersionId: parsed.data.contentVersionId,
      errorMessage: parsed.data.errorMessage,
    },
  );
  if (!updated) {
    res.status(404).json({ error: 'Import job not found.' });
    return;
  }
  res.json({ job: updated });
});

app.delete('/api/admin/content/jobs/:jobId', requireAuth, requireAdmin, (req, res) => {
  const deleted = deleteImportJob(String(req.params.jobId));
  if (!deleted) {
    res.status(404).json({ error: 'Import job not found.' });
    return;
  }
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 5. Admin AI Observability & Execution Map Routes (Strictly Admin-Only)
// ---------------------------------------------------------------------------
app.get('/api/admin/ai-logs', requireAuth, requireAdmin, (req, res) => {
  const result = queryAiLogs({
    operation: typeof req.query.operation === 'string' ? req.query.operation : undefined,
    feature: typeof req.query.feature === 'string' ? req.query.feature : undefined,
    status:
      req.query.status === 'success' || req.query.status === 'error'
        ? req.query.status
        : 'all',
    model: typeof req.query.model === 'string' ? req.query.model : undefined,
    fromDate: typeof req.query.fromDate === 'string' ? req.query.fromDate : undefined,
    toDate: typeof req.query.toDate === 'string' ? req.query.toDate : undefined,
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
    limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined,
  });
  res.json(result);
});

app.get('/api/admin/ai-logs/:requestId', requireAuth, requireAdmin, (req, res) => {
  const log = getAiLogById(String(req.params.requestId));
  if (!log) {
    res.status(404).json({ error: 'AI request log not found.' });
    return;
  }
  res.json({ log });
});

app.get('/api/admin/ai-config', requireAuth, requireAdmin, (_req, res) => {
  res.json({ config: getAiConfig() });
});

const aiConfigPatchSchema = z.object({
  storeRawPromptsAndOutputs: z.boolean().optional(),
  retentionDays: z.number().int().min(1).max(365).optional(),
  redactPii: z.boolean().optional(),
});

app.put('/api/admin/ai-config', requireAuth, requireAdmin, (req, res) => {
  const parsed = aiConfigPatchSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid AI observability config.' });
    return;
  }
  const result = updateAiConfig(parsed.data, req.user.uid);
  res.json(result);
});

app.get('/api/admin/ai-architecture', requireAuth, requireAdmin, (_req, res) => {
  const { summary } = queryAiLogs({});
  const opCounts: Record<string, { count: number; failed: number }> = {};
  for (const item of summary.requestsByOperation) {
    opCounts[item.operation] = { count: item.count, failed: item.failed };
  }
  res.json({
    entries: getExecutionMap(),
    liveOperationCounts: opCounts,
    totalLoggedCalls: summary.totalRequests,
  });
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware or Static Production Build
// ---------------------------------------------------------------------------
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CERTIFYAI full-stack server running on http://localhost:${PORT}`);
  });
}

void startServer();
