import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { initializeApp as initializeAdminApp, getApps as getAdminApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import {
  Workout,
  UserProfile,
  PersonalRecord,
  MuscleId,
  AIWorkoutPlan
} from './src/types';
import { EXERCISE_DATABASE, EXERCISES_MAP, isBodyweightExercise } from './src/lib/exerciseDatabase';
import { DEFAULT_USER_PROFILE } from './src/lib/seedData';
import {
  calculateMuscleExposures,
  buildTrainingRadar,
  calculateEstimated1RM,
  MUSCLE_CATALOG,
  ALL_MUSCLE_IDS
} from './src/lib/muscleMath';

/**
 * Training Intelligence server.
 *
 * Holds NO user data. Accounts live in Firebase Authentication and training data in
 * Firestore (written directly by the app). This server only:
 *   - serves the web app,
 *   - runs the AI coach with the Gemini key kept secret on the server,
 *   - checks every AI request carries a valid Firebase ID token, and rate-limits it.
 */

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// Prevent aggressive browser/mobile proxy caching on all API endpoints
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Native (Capacitor) builds call the API from capacitor://localhost or https://localhost
const ALLOWED_ORIGINS = new Set(
  ['capacitor://localhost', 'https://localhost', 'http://localhost', ...(process.env.ALLOWED_ORIGINS || '').split(',')]
    .map(o => o.trim())
    .filter(Boolean)
);
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

// Validation to ensure templates, individual exercises, or corrupt entries never masquerade as logged workouts
function isGenuineWorkout(w: any): boolean {
  if (!w || typeof w !== 'object' || Array.isArray(w)) return false;
  if (typeof w.id !== 'string' || !w.id.trim()) return false;

  const id = w.id.trim();

  // 1. Must NOT have IDs associated with templates, exercises, sets, or records
  if (
    id.startsWith('template_') ||
    id.startsWith('tpl_') ||
    id.startsWith('ex_') ||
    id.startsWith('we_') ||
    id.startsWith('s_') ||
    id.startsWith('set_') ||
    id.startsWith('rec_') ||
    id.startsWith('pr_')
  ) {
    return false;
  }

  // 2. Reject individual exercise objects masquerading as workouts
  if (w.exerciseId || w.exerciseName) {
    return false;
  }

  // 3. Reject template structures
  if (w.category || w.splitType || w.estimatedMinutes) {
    if (!w.startedAt && !w.completedAt) return false;
  }

  // 4. Must NOT have exercise-specific planning fields at root level
  if (w.targetSets !== undefined && w.durationSeconds === undefined) return false;
  if (w.repMin !== undefined || w.repMax !== undefined || w.suggestedWeightKg !== undefined) return false;

  // 5. Must have an exercises array (workout sessions contain exercises)
  if (!Array.isArray(w.exercises)) {
    return false;
  }

  // 6. Must have real session timing (startedAt or completedAt after Jan 1, 2020)
  if (!w.startedAt && !w.completedAt) return false;
  const timeStr = w.completedAt || w.startedAt;
  const timeNum = new Date(timeStr).getTime();
  if (isNaN(timeNum) || timeNum < 1577836800000) {
    return false;
  }

  return true;
}

// Format athlete names into clean, capitalized real names
function formatAthleteName(rawName?: string | null, email?: string | null): string {
  const cleanEmail = (email || '').trim().toLowerCase();
  let candidate = (rawName || '').trim();

  // 1. If user explicitly provided a real display name (not an email and not generic placeholders)
  if (
    candidate &&
    !candidate.includes('@') &&
    candidate.toLowerCase() !== 'athlete' &&
    candidate.toLowerCase() !== 'user' &&
    candidate.toLowerCase() !== 'guest'
  ) {
    const words = candidate.split(/\s+/).filter(Boolean);
    if (words.length > 0) {
      return words
        .map(w => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    }
    return candidate.charAt(0).toUpperCase() + candidate.slice(1);
  }

  // 2. If no valid name was provided, extract from email
  let handle = '';
  if (cleanEmail && cleanEmail.includes('@')) {
    handle = cleanEmail.split('@')[0];
  } else if (candidate && candidate.includes('@')) {
    handle = candidate.split('@')[0];
  }

  if (handle) {
    let stripped = handle.replace(/^[0-9]+/, '').replace(/[0-9]+$/, '');
    if (/[._+-]/.test(stripped)) {
      const parts = stripped.split(/[._+-]+/).filter(Boolean);
      if (parts.length > 0) {
        return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ');
      }
    }

    if (stripped.length >= 2) {
      return stripped.charAt(0).toUpperCase() + stripped.slice(1).toLowerCase();
    }
    return handle.charAt(0).toUpperCase() + handle.slice(1);
  }

  if (candidate && candidate.length > 0) {
    return candidate.charAt(0).toUpperCase() + candidate.slice(1);
  }

  return 'Athlete';
}


// Server-side Gemini initialization
let genAI: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  if (!genAI && process.env.GEMINI_API_KEY) {
    genAI = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
  }
  return genAI;
}

// Model exhaustion & circuit breaker tracking (e.g. when quota is exceeded on a specific model)
const modelCooldowns = new Map<string, number>();

function isModelCoolingDown(model: string): boolean {
  const expiry = modelCooldowns.get(model);
  if (!expiry) return false;
  if (Date.now() > expiry) {
    modelCooldowns.delete(model);
    return false;
  }
  return true;
}

function markModelExhausted(model: string, durationMs: number = 30 * 60 * 1000) {
  modelCooldowns.set(model, Date.now() + durationMs);
  console.warn(`[Gemini CircuitBreaker] Model ${model} marked cooling down until ${new Date(Date.now() + durationMs).toLocaleTimeString()} due to quota or overload.`);
}

// Resilient Gemini multi-model fallback handler to survive temporary 503 high demand or quota limits
async function generateGeminiContentWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: any;
    config?: any;
    primaryModel?: string;
  }
) {
  // Ordered by measured speed/availability (Dec 2026). gemini-2.5-flash is retired for new
  // keys (404) and gemini-3.8-flash currently hangs, so neither is used. Override with GEMINI_MODELS.
  const configured = (process.env.GEMINI_MODELS || '').split(',').map(m => m.trim()).filter(Boolean);
  const allCandidates = [
    ...(params.primaryModel ? [params.primaryModel] : []),
    ...(configured.length > 0
      ? configured
      : ['gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest', 'gemini-3.1-pro-preview'])
  ];

  // Prioritize unique models, pushing cooling down models to the end
  const uniqueModels = Array.from(new Set(allCandidates));
  const activeModels = uniqueModels.filter(m => !isModelCoolingDown(m));
  const coolingModels = uniqueModels.filter(m => isModelCoolingDown(m));
  const orderedModels = activeModels.length > 0 ? [...activeModels, ...coolingModels] : uniqueModels;

  let lastError: any = null;
  // Whole request must finish before the app gives up (60s); each model call gets its own cap.
  const deadline = Date.now() + 45_000;
  const PER_CALL_TIMEOUT_MS = 25_000;

  for (const model of orderedModels) {
    // Attempt up to 2 tries per model if encountering transient 503 overloaded errors
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < 3_000) throw lastError || new Error('AI request timed out');
      try {
        let timer: NodeJS.Timeout | undefined;
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(Object.assign(new Error(`Model ${model} timed out`), { status: 504 })),
            Math.min(PER_CALL_TIMEOUT_MS, remaining)
          );
        });
        const response = await Promise.race([
          ai.models.generateContent({
            model,
            contents: params.contents,
            config: params.config
          }),
          timeout
        ]).finally(() => clearTimeout(timer));
        return response;
      } catch (err: any) {
        lastError = err;
        const errMsg = String(err?.message || err?.status || '');
        const isQuota = errMsg.includes('resource_exhausted') || errMsg.includes('quota') || errMsg.includes('limit: 25000000') || err?.status === 429;
        const isOverloaded = errMsg.includes('overloaded') || errMsg.includes('503') || errMsg.includes('high demand') || err?.status === 503;

        if (isQuota) {
          markModelExhausted(model, 30 * 60 * 1000); // 30 min cooldown for quota exhaustion
          break; // Don't retry same model if quota is exhausted
        }

        const isGone = err?.status === 404 || errMsg.includes('"code":404') || errMsg.includes('no longer available') || errMsg.includes('NOT_FOUND');
        if (isGone) {
          markModelExhausted(model, 24 * 60 * 60 * 1000); // retired/unknown model: skip for a day
          break;
        }
        const isTimeout = err?.status === 504 || errMsg.includes('timed out');
        if (isTimeout) {
          markModelExhausted(model, 10 * 60 * 1000); // slow right now: try others first for 10 min
          break;
        }

        if (isOverloaded && attempt === 0) {
          // Brief pause before second try for transient high demand
          await new Promise(r => setTimeout(r, 600));
          continue;
        }

        console.warn(`Gemini model ${model} unavailable (attempt ${attempt + 1}: ${errMsg.slice(0, 100)}), attempting fallback...`);
        break;
      }
    }
  }
  throw lastError;
}


// ----------------------------------------------------
// AUTHENTICATION: verify Firebase ID tokens
// ----------------------------------------------------

function resolveFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID) return process.env.FIREBASE_PROJECT_ID;
  if (process.env.VITE_FIREBASE_PROJECT_ID) return process.env.VITE_FIREBASE_PROJECT_ID;
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'firebase-applet-config.json'), 'utf-8'));
    if (cfg.projectId) return cfg.projectId;
  } catch {}
  throw new Error('Firebase project ID not configured (set FIREBASE_PROJECT_ID).');
}

// Verifying ID tokens only needs the project ID (Google's public keys are fetched and cached).
if (getAdminApps().length === 0) {
  initializeAdminApp({ projectId: resolveFirebaseProjectId() });
}

interface VerifiedCaller {
  uid: string;
  isAnonymous: boolean;
  email: string;
  emailVerified: boolean;
  provider: string;
  name?: string;
}

async function verifyCaller(req: express.Request): Promise<VerifiedCaller | null> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    const provider = decoded.firebase?.sign_in_provider || '';
    return {
      uid: decoded.uid,
      isAnonymous: provider === 'anonymous',
      email: (decoded.email || '').toLowerCase(),
      emailVerified: Boolean(decoded.email_verified),
      provider,
      name: decoded.name
    };
  } catch {
    return null;
  }
}

// ----------------------------------------------------
// RATE LIMITING (per account, in memory)
// ----------------------------------------------------

const RATE_LIMITS = {
  member: { perMinute: 12, perDay: 300 },
  guest: { perMinute: 5, perDay: 40 }
};
const usage = new Map<string, { minuteStart: number; minuteCount: number; dayStart: number; dayCount: number }>();

function checkRateLimit(caller: VerifiedCaller): { ok: boolean; retryAfterSec: number } {
  const limits = caller.isAnonymous ? RATE_LIMITS.guest : RATE_LIMITS.member;
  const now = Date.now();
  const u = usage.get(caller.uid) || { minuteStart: now, minuteCount: 0, dayStart: now, dayCount: 0 };
  if (now - u.minuteStart >= 60_000) {
    u.minuteStart = now;
    u.minuteCount = 0;
  }
  if (now - u.dayStart >= 86_400_000) {
    u.dayStart = now;
    u.dayCount = 0;
  }
  if (u.minuteCount >= limits.perMinute) {
    return { ok: false, retryAfterSec: Math.ceil((u.minuteStart + 60_000 - now) / 1000) };
  }
  if (u.dayCount >= limits.perDay) {
    return { ok: false, retryAfterSec: Math.ceil((u.dayStart + 86_400_000 - now) / 1000) };
  }
  u.minuteCount++;
  u.dayCount++;
  usage.set(caller.uid, u);
  return { ok: true, retryAfterSec: 0 };
}

setInterval(() => {
  const cutoff = Date.now() - 86_400_000;
  for (const [uid, u] of usage) if (u.dayStart < cutoff) usage.delete(uid);
}, 60 * 60 * 1000).unref();

// ----------------------------------------------------
// ATHLETE CONTEXT (sent by the app with each AI request)
// ----------------------------------------------------

interface AthleteContext {
  id: string;
  username: string;
  profile: UserProfile;
  workouts: Workout[];
  totalWorkouts: number;
  personalRecords: PersonalRecord[];
}

function readAthleteContext(uid: string, body: any): AthleteContext {
  const ctx = body && typeof body.context === 'object' && body.context ? body.context : {};
  const workouts = (Array.isArray(ctx.workouts) ? ctx.workouts : [])
    .filter(isGenuineWorkout)
    .slice(0, 200)
    .sort((a: Workout, b: Workout) => {
      const tA = new Date(a.completedAt || a.startedAt || 0).getTime();
      const tB = new Date(b.completedAt || b.startedAt || 0).getTime();
      return tB - tA;
    });
  const personalRecords = (Array.isArray(ctx.personalRecords) ? ctx.personalRecords : [])
    .filter((p: any) => p && typeof p.exerciseId === 'string')
    .slice(0, 300);
  const profile = { ...DEFAULT_USER_PROFILE, ...(ctx.profile && typeof ctx.profile === 'object' ? ctx.profile : {}) };
  const total = Number(ctx.totalWorkouts);
  return {
    id: uid,
    username: formatAthleteName(String(ctx.username || profile.name || '').slice(0, 80), ''),
    profile,
    workouts,
    totalWorkouts: Number.isFinite(total) && total >= workouts.length ? total : workouts.length,
    personalRecords
  };
}

/**
 * Plain-text summary of the athlete's logged training for the AI prompt: recent sessions
 * with each exercise's sets and best set, plus personal records. Kept compact (sessions are
 * capped) so long histories don't blow the token budget.
 */
function buildHistoryBrief(user: AthleteContext, maxSessions = 40): string {
  const unit = user.profile?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const conv = (kg: number) => (unit === 'lbs' ? Math.round(kg * 2.20462) : Math.round(kg * 10) / 10);
  const day = (iso?: string) => {
    const d = new Date(iso || '');
    return isNaN(d.getTime()) ? 'unknown date' : d.toISOString().slice(0, 10);
  };
  const sessions = user.workouts.slice(0, maxSessions).map(w => {
    const exercises = (Array.isArray(w.exercises) ? w.exercises : []).map(ex => {
      const sets = (Array.isArray(ex?.sets) ? ex.sets : []).filter(s => s && s.completed !== false);
      const name = ex?.exerciseName || (ex as any)?.name || ex?.exerciseId || 'Exercise';
      if (!sets.length) return `${name} (no sets logged)`;
      const best = sets.reduce((a, b) => ((Number(b.weightKg) || 0) > (Number(a.weightKg) || 0) ? b : a), sets[0]);
      const weight = Number(best.weightKg) || 0;
      const top = weight > 0 ? `${conv(weight)}${unit} x ${Number(best.reps) || 0}` : `${Number(best.reps) || 0} reps`;
      return `${name} ${sets.length} sets (best ${top})`;
    });
    const minutes = Math.round((Number(w.durationSeconds) || 0) / 60);
    const volume = Number(w.totalVolumeKg) || 0;
    const meta = [minutes ? `${minutes} min` : '', volume ? `${conv(volume)}${unit} volume` : ''].filter(Boolean).join(', ');
    return `- ${day(w.completedAt || w.startedAt)} ${w.name || 'Workout'}${meta ? ` (${meta})` : ''}: ${exercises.join('; ') || 'no exercises'}`;
  });
  const prs = [...user.personalRecords]
    .sort((a, b) => (Number(b.estimated1RMKg) || 0) - (Number(a.estimated1RMKg) || 0))
    .slice(0, 30)
    .map(p => `- ${p.exerciseName}: ${conv(Number(p.maxWeightKg) || 0)}${unit} x ${Number(p.maxReps) || 0} (est. 1RM ${conv(Number(p.estimated1RMKg) || 0)}${unit}, ${day(p.achievedAt)})`);
  const shown = sessions.length;
  const lines = [
    `TRAINING HISTORY (${shown} most recent of ${user.totalWorkouts} logged sessions, newest first, weights in ${unit}):`,
    shown ? sessions.join('\n') : '- No workouts logged yet.',
    '',
    'PERSONAL RECORDS:',
    prs.length ? prs.join('\n') : '- None yet.'
  ];
  return lines.join('\n');
}

/** Verifies the caller, applies the rate limit and builds their context. Sends the error response itself. */
async function authorizeAIRequest(req: express.Request, res: express.Response): Promise<AthleteContext | null> {
  const caller = await verifyCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return null;
  }
  const limit = checkRateLimit(caller);
  if (!limit.ok) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    res.status(429).json({ error: `You're sending messages very quickly. Please wait ${limit.retryAfterSec}s and try again.` });
    return null;
  }
  return readAthleteContext(caller.uid, req.body);
}

// ----------------------------------------------------
// LEGACY DATA BRIDGE
// Moves each athlete's data from the old AI Studio server (accounts + JSON file) into
// Firebase the first time they sign in to this version. Nothing is written to the old
// server except a normal sign-in; the app merges the data without overwriting anything.
// ----------------------------------------------------

const LEGACY_SERVER_URL = (process.env.LEGACY_SERVER_URL ?? 'https://training-intelligence.ai.studio').replace(/\/+$/, '');
const LEGACY_GUEST_EMAIL = 'guest@trainingintel.demo';

class LegacyUnavailableError extends Error {}

async function legacyRequest(pathname: string, init: { method?: string; token?: string; body?: unknown } = {}): Promise<{ status: number; data: any }> {
  if (!LEGACY_SERVER_URL) throw new LegacyUnavailableError('Legacy server not configured');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(`${LEGACY_SERVER_URL}${pathname}`, {
      method: init.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {})
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal
    });
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // HTML instead of JSON: the old server is down, asleep or replaced
      throw new LegacyUnavailableError(`Legacy server returned non-JSON (HTTP ${res.status})`);
    }
    if (res.status >= 500) throw new LegacyUnavailableError(`Legacy server error ${res.status}`);
    return { status: res.status, data };
  } catch (err: any) {
    if (err instanceof LegacyUnavailableError) throw err;
    throw new LegacyUnavailableError(err?.name === 'AbortError' ? 'Legacy server timed out' : String(err?.message || err));
  } finally {
    clearTimeout(timer);
  }
}

async function legacyPasswordLogin(email: string, password: string): Promise<string | null> {
  const { status, data } = await legacyRequest('/api/auth/login', { method: 'POST', body: { email, password } });
  return status === 200 && data?.token ? String(data.token) : null;
}

async function legacyDownload(token: string) {
  const exp = await legacyRequest('/api/data/export', { token });
  if (exp.status !== 200 || !exp.data || !Array.isArray(exp.data.workouts)) {
    throw new LegacyUnavailableError(`Legacy export failed (HTTP ${exp.status})`);
  }
  const chat = await legacyRequest('/api/ai/chat-history', { token }).catch(() => null);
  legacyRequest('/api/auth/logout', { method: 'POST', token }).catch(() => {});
  return { archive: exp.data, chatHistory: Array.isArray(chat?.data?.history) ? chat!.data.history : [] };
}

// Password checks go through here, so cap attempts per IP to stop guessing.
const legacyAttempts = new Map<string, { start: number; count: number }>();
function legacyAttemptAllowed(key: string): boolean {
  const now = Date.now();
  const a = legacyAttempts.get(key);
  if (!a || now - a.start > 15 * 60_000) {
    legacyAttempts.set(key, { start: now, count: 1 });
    return true;
  }
  a.count++;
  return a.count <= 10;
}

/** Does this email + password match an account on the old server? (used before creating the Firebase account) */
app.post('/api/legacy/verify', async (req, res) => {
  if (!LEGACY_SERVER_URL) {
    res.json({ valid: false, disabled: true });
    return;
  }
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '').trim();
  if (!email || !password || email === LEGACY_GUEST_EMAIL) {
    res.json({ valid: false });
    return;
  }
  if (!legacyAttemptAllowed(`ip:${req.ip}`) || !legacyAttemptAllowed(`email:${email}`)) {
    res.status(429).json({ error: 'Too many sign-in attempts. Please wait 15 minutes and try again.' });
    return;
  }
  try {
    res.json({ valid: Boolean(await legacyPasswordLogin(email, password)) });
  } catch (err: any) {
    console.warn('[Legacy] verify unavailable:', err?.message);
    res.status(503).json({ error: 'Could not reach the previous version of the app to check your account. Please try again in a minute.' });
  }
});

/**
 * Returns the signed-in athlete's data from the old server.
 * Identity: Google accounts by their verified Google identity; email/password accounts
 * only with the old password (so nobody can claim someone else's data by email alone).
 */
app.post('/api/legacy/export', async (req, res) => {
  if (!LEGACY_SERVER_URL) {
    res.json({ found: false, disabled: true });
    return;
  }
  const caller = await verifyCaller(req);
  if (!caller || caller.isAnonymous) {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }
  if (!caller.email || caller.email === LEGACY_GUEST_EMAIL) {
    res.json({ found: false });
    return;
  }
  try {
    let token: string | null = null;
    if (caller.provider === 'google.com' && caller.emailVerified) {
      const { status, data } = await legacyRequest('/api/auth/google', {
        method: 'POST',
        body: { uid: caller.uid, email: caller.email, displayName: caller.name }
      });
      token = status === 200 && data?.token ? String(data.token) : null;
    } else {
      const password = String(req.body?.password || '').trim();
      if (!password) {
        res.json({ found: false, needsPassword: true });
        return;
      }
      if (!legacyAttemptAllowed(`uid:${caller.uid}`)) {
        res.status(429).json({ error: 'Too many attempts. Please wait 15 minutes.' });
        return;
      }
      token = await legacyPasswordLogin(caller.email, password);
    }
    if (!token) {
      res.json({ found: false });
      return;
    }
    const { archive, chatHistory } = await legacyDownload(token);
    console.log(`[Legacy] Exported ${archive.workouts.length} workouts for ${caller.uid}`);
    res.json({ found: true, archive, chatHistory });
  } catch (err: any) {
    console.warn('[Legacy] export unavailable:', err?.message);
    res.status(503).json({ error: 'Could not reach the previous version of the app. Your data there is safe; we will try again next time you sign in.' });
  }
});

// ----------------------------------------------------
// PUBLIC ROUTES
// ----------------------------------------------------

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    healthy: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    storage: { engine: 'Firebase Firestore (client-side, offline cache)' },
    timestamp: new Date().toISOString()
  });
});

app.get('/api/exercises', (req, res) => {
  res.json(EXERCISE_DATABASE);
});

app.get('/api/exercises/:id', (req, res) => {
  const ex = EXERCISES_MAP[req.params.id as keyof typeof EXERCISES_MAP];
  if (!ex) {
    res.status(404).json({ error: 'Exercise not found' });
    return;
  }
  res.json(ex);
});


// 10. AI Coaching Chat Endpoint
app.post('/api/ai/chat', async (req, res) => {
  try {
    const user = await authorizeAIRequest(req, res);
    if (!user) return;
    const { message, conversationHistory } = req.body;
    if (!message) {
      res.status(400).json({ error: 'Message is required' });
      return;
    }

    const radar = buildTrainingRadar(user.workouts, EXERCISES_MAP);
    const exposures = calculateMuscleExposures(user.workouts, EXERCISES_MAP);

    // Calculate athlete biological age from birthday if provided
    let athleteAge: number | null = null;
    if (user.profile?.birthday) {
      const bDate = new Date(user.profile.birthday);
      if (!isNaN(bDate.getTime())) {
        const now = new Date();
        let age = now.getFullYear() - bDate.getFullYear();
        const m = now.getMonth() - bDate.getMonth();
        if (m < 0 || (m === 0 && now.getDate() < bDate.getDate())) age--;
        if (age >= 0 && age <= 120) athleteAge = age;
      }
    }

    const lastWorkout = user.workouts[0];

    // Detect PR breakthroughs in the most recent workout
    const lastWorkoutPRs: Array<{ exercise: string; weightKg: number; reps: number }> = [];
    if (lastWorkout) {
      for (const pr of user.personalRecords || []) {
        if (pr.workoutId === lastWorkout.id) {
          lastWorkoutPRs.push({
            exercise: pr.exerciseName,
            weightKg: pr.maxWeightKg,
            reps: pr.maxReps
          });
        }
      }
      if (lastWorkoutPRs.length === 0 && Array.isArray(lastWorkout.exercises)) {
        for (const ex of lastWorkout.exercises) {
          const prSets = (ex.sets || []).filter((s: any) => s && s.completed && s.isPR);
          for (const ps of prSets) {
            lastWorkoutPRs.push({
              exercise: ex.exerciseName,
              weightKg: Number(ps.weightKg) || 0,
              reps: Number(ps.reps) || 0
            });
          }
        }
      }
    }

    // Detect exercises in last workout where weights were noticeably lighter than expected (>= 25% drop)
    const notablyLighterExercises: Array<{
      exercise: string;
      actualWeightKg: number;
      historicalBestKg: number;
      percentDrop: number;
    }> = [];

    if (lastWorkout && Array.isArray(lastWorkout.exercises)) {
      for (const ex of lastWorkout.exercises) {
        const histPR = (user.personalRecords || []).find(p => p.exerciseId === ex.exerciseId);
        if (histPR && histPR.maxWeightKg >= 20 && histPR.workoutId !== lastWorkout.id) {
          const topWorkingSet = (ex.sets || [])
            .filter((s: any) => s && s.completed && !s.isBodyweight && s.type !== 'warmup')
            .reduce((max: any, s: any) => (Number(s.weightKg) || 0) > (Number(max?.weightKg) || 0) ? s : max, null);

          if (topWorkingSet && Number(topWorkingSet.weightKg) > 0) {
            const actualWeight = Number(topWorkingSet.weightKg);
            const expectedWeight = histPR.maxWeightKg;
            const drop = Math.round(((expectedWeight - actualWeight) / expectedWeight) * 100);
            if (drop >= 25) {
              notablyLighterExercises.push({
                exercise: ex.exerciseName,
                actualWeightKg: actualWeight,
                historicalBestKg: expectedWeight,
                percentDrop: drop
              });
            }
          }
        }
      }
    }

    // Build rich, structured training history context safely
    const recentWorkoutsSummary = user.workouts.slice(0, 5).map(w => ({
      name: w.name,
      date: (() => {
        try {
          const d = new Date(w.completedAt || w.startedAt);
          return isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10);
        } catch {
          return new Date().toISOString().slice(0, 10);
        }
      })(),
      durationMinutes: Math.round((w.durationSeconds || 0) / 60) || 45,
      totalVolumeKg: w.totalVolumeKg,
      exercises: (w.exercises || []).map(ex => {
        const setsArr: any[] = Array.isArray(ex?.sets)
          ? ex.sets
          : (ex?.sets && typeof ex.sets === 'object'
            ? Object.values(ex.sets)
            : (typeof ex?.sets === 'number'
              ? Array.from({ length: ex.sets }).map(() => ({ weightKg: (ex as any).suggestedWeightKg || (ex as any).weightKg || 0, reps: (ex as any).repMin || (ex as any).reps || 0 }))
              : []));
        return {
          name: ex.exerciseName || ex.exerciseId,
          setsCount: setsArr.length,
          topSet: setsArr.reduce((max, s) => (Number(s?.weightKg) || 0) > (Number(max?.weightKg) || 0) ? s : max, setsArr[0] || { weightKg: 0, reps: 0 })
        };
      })
    }));

    // Build structured domain context without dumping raw database
    const contextSummary = {
      athleteName: user.username,
      athleteBirthday: user.profile?.birthday || 'Not specified',
      athleteBiologicalAge: athleteAge ? `${athleteAge} years old` : 'Not specified',
      userGoal: user.profile.primaryGoal,
      experienceLevel: user.profile.experienceLevel,
      totalLoggedWorkouts: user.totalWorkouts,
      weeklyWorkoutsCount: radar.weeklyWorkoutsCount,
      weeklyVolumeKg: radar.weeklyVolumeKg,
      pushPullRatio: radar.pushPullRatio,
      upperLowerRatio: radar.upperLowerRatio,
      todaySuggestedFocus: radar.suggestedFocusToday,
      recentPerformanceSignals: {
        lastWorkoutName: lastWorkout?.name || null,
        recentPRsAchieved: lastWorkoutPRs,
        notablyLighterLifts: notablyLighterExercises
      },
      highFatigueMuscles: radar.highExposureMuscles.map(m => ({
        name: m.name,
        daysAgo: m.daysSinceTraining,
        sets7d: m.effectiveSets7d
      })),
      freshRecoveredMuscles: radar.recoveredMuscles.map(m => ({
        name: m.name,
        daysAgo: m.daysSinceTraining,
        sets7d: m.effectiveSets7d
      })),
      neglectedMuscles: radar.neglectedMuscles.map(m => m.name),
      recentPersonalRecords: user.personalRecords.slice(0, 5).map(p => ({
        exercise: p.exerciseName,
        weight: p.maxWeightKg,
        reps: p.maxReps,
        estimated1RM: p.estimated1RMKg
      })),
      recentCompletedWorkouts: recentWorkoutsSummary
    };

    const getFallbackReply = () => {
      const lower = (message || '').toLowerCase();
      let responseText = '';

      if (lower.includes('pr') || lower.includes('record') || lower.includes('personal best') || lower.includes('max')) {
        if (lastWorkoutPRs.length > 0) {
          const prList = lastWorkoutPRs.map(p => `• ${p.exercise}: ${p.weightKg} kg × ${p.reps} reps`).join('\n');
          responseText = `Your recent PRs:\n\n${prList}\n\nSolid progress. Next time you hit these movements, try aiming for 1 more rep or a small 1-2 kg bump.`;
        } else if (user.personalRecords && user.personalRecords.length > 0) {
          const topPRs = user.personalRecords.slice(0, 3).map(p => `• ${p.exerciseName}: ${p.maxWeightKg} kg × ${p.maxReps} (Est 1RM: ${p.estimated1RMKg} kg)`).join('\n');
          responseText = `Your top PRs right now:\n\n${topPRs}\n\nKeep focusing on small, consistent progressive overload on your main lifts.`;
        } else {
          responseText = `You don't have any logged PRs yet. Once you complete sets that beat your previous numbers, they'll show up here automatically.`;
        }
      } else if (lower.includes('sore') || lower.includes('recover') || lower.includes('fatigue') || lower.includes('rest') || lower.includes('fresh')) {
        const fatigued = radar.highExposureMuscles.map(m => m.name).join(', ') || 'None';
        const recovered = radar.recoveredMuscles.map(m => m.name).join(', ') || 'All muscle groups balanced';
        responseText = `Current recovery state:\n\n• High fatigue / recovering: ${fatigued}\n• Fresh and ready: ${recovered}\n\nIf you train today, hit the fresh groups and give the fatigued muscles another 24-48 hours.`;
      } else if (lower.includes('last workout') || lower.includes('previous workout') || lower.includes('how did i do') || lower.includes('how was my')) {
        if (lastWorkout) {
          const mins = Math.round((lastWorkout.durationSeconds || 0) / 60) || 45;
          const vol = (lastWorkout.totalVolumeKg || 0).toLocaleString();
          const exCount = (lastWorkout.exercises || []).length;
          responseText = `Last workout was ${lastWorkout.name} (${mins} mins, ${vol} kg total volume across ${exCount} exercises). Solid session. Make sure you're getting enough protein and rest to recover.`;
        } else {
          responseText = `You haven't logged any completed workouts yet. Once you finish your first session, I'll break down your volume and recovery right here.`;
        }
      } else if (lower.includes('today') || lower.includes('train') || lower.includes('workout') || lower.includes('split') || lower.includes('routine')) {
        const ready = radar.recoveredMuscles.slice(0, 3).map(m => m.name).join(', ') || 'Full Body';
        responseText = `Hit ${radar.suggestedFocusToday.title} today. Your ${ready} are recovered and ready for work.\n\nLet me know if you want me to generate the full routine or if you have specific exercises in mind.`;
      } else {
        const ready = radar.recoveredMuscles.slice(0, 2).map(m => m.name).join(' and ') || 'balanced muscles';
        responseText = `Your ${ready} are fresh and recovered today. ${radar.suggestedFocusToday.title} is the recommended split based on your recent training.\n\nWhat do you want to hit today?`;
      }

      return {
        reply: responseText,
        referencedMuscles: radar.suggestedFocusToday.muscles,
        suggestedActions: [
          'What should I train today?',
          'Generate a workout for today',
          'How was my last workout?'
        ]
      };
    };

    const ai = getGeminiClient();

    if (!ai) {
      res.json(getFallbackReply());
      return;
    }

    const systemInstruction = `You are a real, experienced personal strength coach chatting directly with athlete ${user.username}.
Talk like a knowledgeable human friend or coach texting in real life.

COACHING VOICE & TONE:
1. TALK LIKE A REAL HUMAN (NO SCRIPTED OR CORNY FLUFF):
- Be direct, conversational, and natural.
- Zero cheesy gym hype, slogans, or cheerleading ("Crush it champ", "Let's get after it", "Keep up the phenomenal work", "Proud of you").
- Zero robotic corporate or medical jargon ("neuromuscular system consolidation", "optimal hypertrophy stimulus", "supercompensation kinetics", "intelligence session"). Speak in normal gym terms: weights, sets, reps, fatigue, rest, good form, soreness, volume.
- Zero boilerplate sign-offs or repetitive closing questions ("What would you like to zero in on next?", "How can I assist your fitness journey?"). When you've answered the question, stop.

2. STRAIGHT TO THE POINT (SHORT & PUNCHY):
- Answer the user's exact question or message immediately in the very first sentence.
- Keep answers concise and punchy (1 to 3 short paragraphs or quick bullet points). Never write a long boring essay unless the user explicitly requested a detailed deep-dive.
- No filler openings ("Great question!", "Certainly!", "I would be happy to help!").

3. DEEPLY PERSONALIZED (USE CHAT HISTORY & RECENT CONTEXT):
- NEVER start messages by congratulating them on a PR or checking on light lifts. Only mention PRs or past numbers if the athlete explicitly asked about them or if it directly and naturally answers their question.
- Do not repeat the same phrases or templates across conversation turns.
- Pay close attention to what the athlete told you earlier in this chat (injuries, tiredness, goals, equipment, preferences) and build on it naturally like a real coach who actually listened.

4. 100% PLAIN TEXT ONLY (STRICT ZERO ASTERISKS):
- Never use asterisks (*) or double asterisks (**). Do not format text in bold or italic markdown.
- Never write words between asterisks. Write in plain, clean English text.
- If using lists, use simple bullet dots (•) or dashes (-).

ATHLETE TRAINING CONTEXT:
- Athlete Name: ${user.username}
- Goal: ${user.profile?.primaryGoal || 'Strength and hypertrophy'}
- Biological Age: ${athleteAge ? `${athleteAge} years old` : 'Not specified'}
- Recommended Split Today: ${radar.suggestedFocusToday.title}
- Fresh Recovered Muscle Groups: ${radar.recoveredMuscles.slice(0, 4).map(m => m.name).join(', ') || 'All balanced'}
- Fatigued / Resting Groups: ${radar.highExposureMuscles.slice(0, 3).map(m => m.name).join(', ') || 'None'}
- Total Workouts Logged: ${user.totalWorkouts}
- Last Workout: ${lastWorkout ? `${lastWorkout.name} (${Math.round((lastWorkout.durationSeconds || 0) / 60) || 45} mins)` : 'None yet'}

${buildHistoryBrief(user)}

You have the athlete's real logged history above. When they ask about their past training, progress, records, volume or what they did on a given day, answer from it with specific dates and numbers. If something they ask about is older than what is listed, say you can see their most recent sessions and records rather than claiming they have no history.`;

    // Build clean alternating conversation turns for Gemini
    const sanitizedTurns: Array<{ role: 'user' | 'model'; text: string }> = [];
    if (Array.isArray(conversationHistory)) {
      // Keep up to 14 recent turns for deep personalization without token bloating
      for (const turn of conversationHistory.slice(-14)) {
        if (turn && turn.text && typeof turn.text === 'string' && turn.text.trim()) {
          const role = (turn.sender === 'assistant' || turn.sender === 'model') ? 'model' : 'user';
          sanitizedTurns.push({ role, text: turn.text.trim() });
        }
      }
    }

    // Gemini requires multi-turn contents to start with a 'user' turn.
    // Discard any initial welcome message from the model.
    while (sanitizedTurns.length > 0 && sanitizedTurns[0].role === 'model') {
      sanitizedTurns.shift();
    }

    // Append the latest user query
    sanitizedTurns.push({ role: 'user', text: message.trim() });

    // Collapse consecutive same-role turns into single turns to maintain valid alternating format
    const chatContents: Array<{ role: string; parts: Array<{ text: string }> }> = [];
    for (const turn of sanitizedTurns) {
      if (chatContents.length > 0 && chatContents[chatContents.length - 1].role === turn.role) {
        chatContents[chatContents.length - 1].parts[0].text += `\n\n${turn.text}`;
      } else {
        chatContents.push({
          role: turn.role,
          parts: [{ text: turn.text }]
        });
      }
    }

    try {
      const response = await generateGeminiContentWithFallback(ai, {
        contents: chatContents,
        config: {
          systemInstruction,
          temperature: 0.7
        },
      });

      let reply = response.text || "Here is my assessment of your current training state.";
      // Clean up all asterisks completely so no bold/italic markdown or text between asterisks ever leaks
      reply = reply
        .replace(/\*{1,3}([^*]+?)\*{1,3}/g, '$1')
        .replace(/\*/g, '')
        .trim();

      res.json({
        reply,
        referencedMuscles: radar.suggestedFocusToday.muscles,
        suggestedActions: [
          'What should I train today?',
          'Generate a workout for today',
          'How was my last workout?'
        ]
      });
    } catch (modelErr) {
      console.warn('Gemini models unavailable, falling back to local coach intelligence:', modelErr);
      res.json(getFallbackReply());
    }
  } catch (err: any) {
    console.error('AI chat error:', err);
    res.status(500).json({ error: 'AI consultation failed', message: err.message });
  }
});

// Deterministic algorithmic workout builder supporting any muscle focus and split
function buildAlgorithmicWorkout(
  targetFocus: string,
  targetMinutes: number,
  equipment: string = 'Standard Gym',
  radar: any
): AIWorkoutPlan {
  const f = targetFocus.toLowerCase();
  let exercises: any[] = [];
  let warmup = '5 min dynamic mobility + 2 ramp-up warmup sets before first working movement.';

  if (f.includes('push') || f.includes('chest') || f.includes('pec')) {
    exercises = [
      {
        exerciseId: 'barbell_bench_press',
        exerciseName: 'Barbell Bench Press',
        sets: 3,
        repMin: 6,
        repMax: 8,
        rir: 2,
        restSeconds: 150,
        coachingNote: 'Retract and depress scapulae. Drive through floor.'
      },
      {
        exerciseId: 'incline_dumbbell_press',
        exerciseName: 'Incline Dumbbell Bench Press',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 120,
        coachingNote: 'Focus on upper clavicular stretch at the bottom.'
      },
      {
        exerciseId: 'dumbbell_lateral_raise',
        exerciseName: 'Dumbbell Lateral Raise',
        sets: 4,
        repMin: 12,
        repMax: 15,
        rir: 1,
        restSeconds: 75,
        coachingNote: 'Lead with elbows in scapular plane with controlled negative.'
      },
      {
        exerciseId: 'triceps_rope_pushdown',
        exerciseName: 'Cable Triceps Pushdown',
        sets: 3,
        repMin: 10,
        repMax: 12,
        rir: 1,
        restSeconds: 90,
        coachingNote: 'Push down with elbows pinned; works with all handles (rope, straight bar, V-bar).'
      }
    ];
  } else if (f.includes('pull') || f.includes('back') || f.includes('lat')) {
    exercises = [
      {
        exerciseId: 'barbell_bent_over_row',
        exerciseName: 'Barbell Bent-Over Row',
        sets: 3,
        repMin: 6,
        repMax: 8,
        rir: 2,
        restSeconds: 150,
        coachingNote: 'Pull to lower abdomen, hold 1s at top contraction.'
      },
      {
        exerciseId: 'lat_pulldown',
        exerciseName: 'Lat Pulldown (Wide/Neutral Grip)',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 120,
        coachingNote: 'Drive elbows down into back pockets, control return.'
      },
      {
        exerciseId: 'face_pulls',
        exerciseName: 'Cable Face Pull',
        sets: 3,
        repMin: 12,
        repMax: 15,
        rir: 1,
        restSeconds: 75,
        coachingNote: 'Rotate thumbs backwards at finish to engage external rotators.'
      },
      {
        exerciseId: 'barbell_bicep_curl',
        exerciseName: 'Barbell Bicep Curl',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 1,
        restSeconds: 90,
        coachingNote: 'Strict form with full extension at the bottom.'
      }
    ];
  } else if (f.includes('leg') || f.includes('quad') || f.includes('hamstring') || f.includes('glute') || f.includes('lower')) {
    exercises = [
      {
        exerciseId: 'barbell_back_squat',
        exerciseName: 'Barbell Back Squat',
        sets: 4,
        repMin: 5,
        repMax: 6,
        rir: 2,
        restSeconds: 180,
        coachingNote: 'Hit parallel depth with knees tracking toes.'
      },
      {
        exerciseId: 'romanian_deadlift',
        exerciseName: 'Romanian Deadlift (RDL)',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 150,
        coachingNote: 'Hinge hips backwards, maximize hamstring stretch.'
      },
      {
        exerciseId: 'leg_extension',
        exerciseName: 'Seated Leg Extension',
        sets: 3,
        repMin: 12,
        repMax: 15,
        rir: 1,
        restSeconds: 90,
        coachingNote: '1-second pause at top lockout to stress rectus femoris.'
      },
      {
        exerciseId: 'standing_calf_raise',
        exerciseName: 'Standing Calf Raise',
        sets: 4,
        repMin: 12,
        repMax: 15,
        rir: 1,
        restSeconds: 60,
        coachingNote: '2-second deep stretch at the bottom of every rep.'
      }
    ];
  } else if (f.includes('shoulder') || f.includes('arm') || f.includes('delt')) {
    exercises = [
      {
        exerciseId: 'overhead_barbell_press',
        exerciseName: 'Overhead Barbell Press (OHP)',
        sets: 3,
        repMin: 6,
        repMax: 8,
        rir: 2,
        restSeconds: 150,
        coachingNote: 'Brace core and glutes, press vertically.'
      },
      {
        exerciseId: 'dumbbell_lateral_raise',
        exerciseName: 'Dumbbell Lateral Raise',
        sets: 4,
        repMin: 12,
        repMax: 15,
        rir: 1,
        restSeconds: 60,
        coachingNote: 'Raise in the scapular plane with smooth control.'
      },
      {
        exerciseId: 'incline_dumbbell_curl',
        exerciseName: 'Incline Dumbbell Bicep Curl',
        sets: 3,
        repMin: 10,
        repMax: 12,
        rir: 1,
        restSeconds: 75,
        coachingNote: 'Deep stretch on the long head of the bicep.'
      },
      {
        exerciseId: 'overhead_cable_triceps_extension',
        exerciseName: 'Overhead Cable Triceps Extension',
        sets: 3,
        repMin: 10,
        repMax: 12,
        rir: 1,
        restSeconds: 75,
        coachingNote: 'Emphasize long head triceps stretch behind the head.'
      }
    ];
  } else if (f.includes('upper')) {
    exercises = [
      {
        exerciseId: 'incline_dumbbell_press',
        exerciseName: 'Incline Dumbbell Bench Press',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 120,
        coachingNote: 'Full chest stretch, control negative.'
      },
      {
        exerciseId: 'chest_supported_t_bar_row',
        exerciseName: 'Chest-Supported Row',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 120,
        coachingNote: 'Squeeze mid-back rhomboids together.'
      },
      {
        exerciseId: 'dumbbell_lateral_raise',
        exerciseName: 'Dumbbell Lateral Raise',
        sets: 3,
        repMin: 12,
        repMax: 15,
        rir: 1,
        restSeconds: 60,
        coachingNote: 'Consistent cadence without swinging.'
      },
      {
        exerciseId: 'triceps_rope_pushdown',
        exerciseName: 'Cable Triceps Pushdown',
        sets: 3,
        repMin: 10,
        repMax: 12,
        rir: 1,
        restSeconds: 75,
        coachingNote: 'Lock out fully at the bottom; works with any handle.'
      }
    ];
  } else {
    // Full Body / General
    exercises = [
      {
        exerciseId: 'barbell_back_squat',
        exerciseName: 'Barbell Back Squat',
        sets: 3,
        repMin: 6,
        repMax: 8,
        rir: 2,
        restSeconds: 150,
        coachingNote: 'Solid brace, descend under control.'
      },
      {
        exerciseId: 'barbell_bench_press',
        exerciseName: 'Barbell Bench Press',
        sets: 3,
        repMin: 6,
        repMax: 8,
        rir: 2,
        restSeconds: 150,
        coachingNote: 'Smooth descent to mid-sternum.'
      },
      {
        exerciseId: 'lat_pulldown',
        exerciseName: 'Lat Pulldown (Wide/Neutral Grip)',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 120,
        coachingNote: 'Drive elbows down into torso.'
      },
      {
        exerciseId: 'romanian_deadlift',
        exerciseName: 'Romanian Deadlift (RDL)',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 120,
        coachingNote: 'Pure hip hinge with flat back.'
      }
    ];
  }

  return {
    name: `${targetFocus}`,
    targetFocus: targetFocus,
    durationMinutes: targetMinutes,
    rationale: `Session dialed in for your recovery today. Hits primary compound movements with solid working volume while resting fatigued muscles.`,
    warmupTip: warmup,
    exercises
  };
}

// 11. AI Structured Workout Generator Endpoint
app.post('/api/ai/workout', async (req, res) => {
  try {
    const user = await authorizeAIRequest(req, res);
    if (!user) return;
    const { focus, durationMinutes, equipment, intensity } = req.body;
    const radar = buildTrainingRadar(user.workouts, EXERCISES_MAP);
    const exposures = calculateMuscleExposures(user.workouts, EXERCISES_MAP);

    const targetMinutes = durationMinutes || 50;
    const targetFocus = focus || radar.suggestedFocusToday.title;

    const ai = getGeminiClient();

    if (!ai) {
      // Deterministic evidence-based workout generator fallback
      const plan = buildAlgorithmicWorkout(targetFocus, targetMinutes, equipment, radar);
      res.json(plan);
      return;
    }

    try {
      // Concise exercise catalog payload to save prompt tokens and preserve quota
      const availableExercisesList = EXERCISE_DATABASE.map(e => ({
        id: e.id,
        name: e.name,
        category: e.category,
        equipment: e.equipment
      }));

      const prompt = `Create a structured workout plan for:
- Target Focus: ${targetFocus}
- Duration: ${targetMinutes} minutes
- Equipment Available: ${equipment || 'Standard Gym'}
- Intensity/RIR: 1-2 RIR target
- Current Recovered Groups: ${radar.recoveredMuscles.map((m: any) => m.name).join(', ') || 'All balanced'}
- Fatigued Groups to Protect: ${radar.highExposureMuscles.map((m: any) => m.name).join(', ') || 'None'}

Use the athlete's recent history to pick sensible working weights and progressions and to avoid repeating the exact same session:
${buildHistoryBrief(user, 12)}

Available Exercise Catalog:
${JSON.stringify(availableExercisesList)}

Return ONLY valid JSON adhering strictly to this schema:
{
  "name": "string",
  "targetFocus": "string",
  "durationMinutes": number,
  "rationale": "string",
  "warmupTip": "string",
  "exercises": [
    {
      "exerciseId": "exact id from catalog",
      "exerciseName": "exact name from catalog",
      "sets": number,
      "repMin": number,
      "repMax": number,
      "rir": number,
      "restSeconds": number,
      "coachingNote": "string"
    }
  ]
}`;

      const response = await generateGeminiContentWithFallback(ai, {
        contents: prompt,
        config: {
          responseMimeType: 'application/json'
        },
      });

      let rawText = response.text || '';
      // Strip any markdown code fence wrappers if present
      rawText = rawText.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();

      const parsed: AIWorkoutPlan = JSON.parse(rawText);
      if (parsed && Array.isArray(parsed.exercises) && parsed.exercises.length > 0) {
        res.json(parsed);
        return;
      }
    } catch (aiErr) {
      console.warn('Gemini generation fallback engaged:', aiErr);
    }

    // Safe fallback if Gemini fails or returns incomplete structure
    const fallbackPlan = buildAlgorithmicWorkout(targetFocus, targetMinutes, equipment, radar);
    res.json(fallbackPlan);
  } catch (err: any) {
    console.error('AI workout generation error:', err);
    res.status(500).json({ error: 'Workout generation failed', message: err.message });
  }
});


// ----------------------------------------------------
// VITE DEV MIDDLEWARE / STATIC ASSETS
// ----------------------------------------------------
async function startServer() {
  // Unknown API routes (including the retired /api/auth/* and data routes) get a clear 404
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found. Accounts and data now live in Firebase; update the app.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Training Intelligence server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
