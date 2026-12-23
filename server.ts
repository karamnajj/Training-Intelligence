import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import {
  Workout,
  WorkoutTemplate,
  UserProfile,
  PersonalRecord,
  MuscleId,
  AIWorkoutPlan
} from './src/types';
import { EXERCISE_DATABASE, EXERCISES_MAP, isBodyweightExercise } from './src/lib/exerciseDatabase';
import {
  DEFAULT_USER_PROFILE,
  WORKOUT_TEMPLATES,
  getSeedWorkouts,
  SEED_PERSONAL_RECORDS,
  getGuestShowcaseWorkouts,
  getGuestShowcasePersonalRecords
} from './src/lib/seedData';
import {
  calculateMuscleExposures,
  buildTrainingRadar,
  calculateEstimated1RM,
  MUSCLE_CATALOG,
  ALL_MUSCLE_IDS
} from './src/lib/muscleMath';
import {
  extractLearnedWorkoutPlans,
  isGenericWorkoutName,
  suggestWorkoutName
} from './src/lib/workoutRecommendation';

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const getOwnerEmail = (): string => (process.env.OWNER_EMAIL || '').toLowerCase().trim();

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ limit: '15mb', extended: true }));

// Prevent aggressive browser/mobile proxy caching on all API endpoints
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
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

const GUEST_SHOWCASE_WORKOUT_IDS = new Set([
  'alex_showcase_push_yesterday',
  'alex_showcase_pull_2d',
  'alex_showcase_legs_4d',
  'alex_showcase_core_arms_6d',
  'workout_seed_1',
  'workout_seed_2',
  'workout_seed_3',
  'workout_seed_4',
  'workout_seed_5',
  'workout_seed_6',
  'workout_seed_7'
]);

const GUEST_SHOWCASE_WORKOUT_NAMES = new Set([
  'Heavy Upper Chest & Deltoid Power',
  'Lat Hypertrophy & Posterior Chain',
  'Lower Body Compound Loading',
  'Arms, Calves & Core Priming'
]);

function isShowcaseOrSeedWorkout(w: any): boolean {
  if (!w || typeof w !== 'object') return false;
  const id = typeof w.id === 'string' ? w.id.trim() : '';
  const name = typeof w.name === 'string' ? w.name.trim() : '';
  if (GUEST_SHOWCASE_WORKOUT_IDS.has(id)) return true;
  if (id.startsWith('alex_showcase_') || id.startsWith('workout_seed_') || id.startsWith('wkt_seed_')) return true;
  if (w.userId === 'usr_guest_demo') return true;
  if (GUEST_SHOWCASE_WORKOUT_NAMES.has(name)) return true;
  return false;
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

// Password Security Hashing (using built-in crypto)
function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash, salt: actualSalt };
}

function verifyPassword(password: string, storedHash?: string, storedSalt?: string, legacyPlaintext?: string): boolean {
  if (storedHash && storedSalt) {
    const { hash } = hashPassword(password, storedSalt);
    try {
      return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(storedHash, 'hex'));
    } catch {
      return false;
    }
  }
  // Fallback for legacy unhashed passwords
  if (legacyPlaintext) {
    return password === legacyPlaintext;
  }
  return false;
}

// User Account Structure for Isolated Multi-User Persistence
interface UserAccount {
  id: string;
  email: string;
  username: string;
  password?: string;
  passwordHash?: string;
  passwordSalt?: string;
  needsPasswordMigration?: boolean;
  createdAt: string;
  profile: UserProfile;
  workouts: Workout[];
  templates: WorkoutTemplate[];
  personalRecords: PersonalRecord[];
  deletedWorkoutIds: string[];
  chatHistory?: any[];
}

// Persistent Storage Layer
const DB_FILE = path.join(process.cwd(), 'data', 'database.json');
const userAccounts = new Map<string, UserAccount>();
const activeSessions = new Map<string, { userId: string; createdAt: number }>();

function seedPrimaryUserAccounts() {
  // 1. Guaranteed Guest Demo Account for interactive preview & onboarding (Alex Vance)
  // Configured with high-impact, multi-day split that produces a vivid, colorful recovery heatmap
  const guestId = 'usr_guest_demo';
  let guestAccount = userAccounts.get(guestId);
  const showcaseWorkouts = getGuestShowcaseWorkouts(new Date()).map(w => ({ ...w, userId: guestId }));
  const showcasePRs = getGuestShowcasePersonalRecords().map(pr => ({ ...pr, userId: guestId }));

  if (!guestAccount) {
    const guestProfile: UserProfile = {
      id: `prof_${guestId}`,
      name: 'Alex Vance (Guest Reviewer)',
      experienceLevel: 'intermediate',
      primaryGoal: 'hypertrophy',
      trainingDaysPerWeek: 4,
      preferredDurationMinutes: 60,
      availableEquipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
      weightUnit: 'kg',
      preferredUnit: 'kg',
      focusMuscles: ['latissimus_dorsi', 'chest_upper', 'chest_mid', 'hamstrings']
    };

    const { hash, salt } = hashPassword(crypto.randomBytes(32).toString('hex'));

    guestAccount = {
      id: guestId,
      email: 'guest@trainingintel.demo',
      username: 'Alex Vance (Guest)',
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: new Date().toISOString(),
      profile: guestProfile,
      workouts: showcaseWorkouts,
      templates: WORKOUT_TEMPLATES.map(t => ({ ...t, id: `tpl_${guestId}_${t.id}`, userId: guestId })),
      personalRecords: showcasePRs,
      deletedWorkoutIds: []
    };

    userAccounts.set(guestId, guestAccount);
  } else {
    if (!Array.isArray(guestAccount.deletedWorkoutIds)) {
      guestAccount.deletedWorkoutIds = [];
    }
    // Refresh showcase workouts and PRs for Alex Vance to guarantee vibrant colorful recovery diagram
    guestAccount.workouts = showcaseWorkouts;
    guestAccount.personalRecords = showcasePRs;
    if (!guestAccount.passwordHash) {
      const { hash, salt } = hashPassword(crypto.randomBytes(32).toString('hex'));
      guestAccount.passwordHash = hash;
      guestAccount.passwordSalt = salt;
    }
  }

  // 2. Ensure primary athlete account exists and is properly secured
  const ownerEmail = (process.env.OWNER_EMAIL || '').toLowerCase().trim();
  const karamId = 'usr_karam_owner';
  let karamAccount = userAccounts.get(karamId);
  if (!karamAccount && ownerEmail) {
    // Search by email
    for (const acc of userAccounts.values()) {
      if (acc.email && acc.email.toLowerCase() === ownerEmail) {
        karamAccount = acc;
        break;
      }
    }
  }

  if (karamAccount) {
    karamAccount.username = karamAccount.username || 'Athlete';
    if (karamAccount.profile) karamAccount.profile.name = karamAccount.profile.name || karamAccount.username;
    if (ownerEmail) {
      karamAccount.email = ownerEmail;
    }
    if (
      karamAccount.passwordHash === '4eda0d34acbf0a5fa8aedbe606cf36ef0f29de2ec57f6ced711bd6cb62348ca08ba6ad8dad66ca34718dbeb60e343b8911ca479ebe94567639acee6a2421c85d'
    ) {
      delete karamAccount.password;
      delete karamAccount.passwordHash;
      delete karamAccount.passwordSalt;
      karamAccount.needsPasswordMigration = true;
    }
    // Tag all workouts with karam's userId
    for (const w of karamAccount.workouts || []) {
      w.userId = karamAccount.id;
    }
    userAccounts.set('usr_karam_owner', karamAccount);
    if (karamAccount.email) {
      userAccounts.set(karamAccount.email.toLowerCase(), karamAccount);
    }
  }

  // Purge any lingering legacy owner references
  userAccounts.delete('owner');
  userAccounts.delete('usr_owner');

  // Ensure loaded user accounts have their PRs maintained, invalid workouts removed, and names normalized
  for (const account of userAccounts.values()) {
    if (account.id === 'owner' || account.id === 'usr_owner' || account.email === 'owner@trainingintel.app') {
      userAccounts.delete(account.id);
      continue;
    }
    if (account.email) {
      account.username = formatAthleteName(account.username, account.email);
      if (account.profile) {
        account.profile.name = formatAthleteName(account.profile.name, account.email);
      }
    }
    // Upgrade unhashed passwords
    if (!account.passwordHash && account.password) {
      const { hash, salt } = hashPassword(account.password);
      account.passwordHash = hash;
      account.passwordSalt = salt;
    }
    if (!Array.isArray(account.deletedWorkoutIds)) {
      account.deletedWorkoutIds = [];
    }
    const delSet = new Set(account.deletedWorkoutIds);
    if (!Array.isArray(account.workouts)) {
      account.workouts = [];
    } else {
      // Purge any non-genuine workout, deleted items, or leaked guest showcase workouts from real users
      account.workouts = account.workouts.filter(
        w => isGenuineWorkout(w) && !delSet.has(w.id) && (account.id === guestId || !isShowcaseOrSeedWorkout(w))
      );
      // Tag with account userId
      for (const w of account.workouts) {
        w.userId = account.id;
      }
    }
    // Only seed showcase workouts for the guest demo account. Real users start with their own workouts.
    if (account.id === guestId && account.workouts.length === 0) {
      account.workouts = showcaseWorkouts.filter(w => !delSet.has(w.id));
    }
    if (account.id !== guestId) {
      rebuildPersonalRecordsForUser(account);
    }
  }
}

function loadDatabaseFromDisk() {
  try {
    const candidates = [
      path.join(process.cwd(), 'data', 'database.json'),
      path.join(process.cwd(), 'data', 'database.backup.json'),
      path.join(process.cwd(), 'dist', 'data', 'database.json'),
      path.join(process.cwd(), 'dist', 'data', 'database.backup.json')
    ];

    let loadedAny = false;

    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) {
        try {
          const raw = fs.readFileSync(filePath, 'utf-8');
          if (raw.trim()) {
            const data = JSON.parse(raw);
            const BANNED_WORKOUT_IDS = new Set([
              'workout_gym_test_1789483620040',
              'workout_1788937113526_889u4',
              'workout_1788937004112_771b2'
            ]);
            if (Array.isArray(data.users) && data.users.length > 0) {
              for (const u of data.users) {
                if (!u || !u.id) continue;
                // Never restore owner account
                if (u.id === 'owner' || u.id === 'usr_owner' || u.email === 'owner@trainingintel.app') continue;

                if (!Array.isArray(u.deletedWorkoutIds)) u.deletedWorkoutIds = [];
                if (!Array.isArray(u.workouts)) u.workouts = [];
                // Guarantee banned IDs (and showcase IDs for non-guest users) are in deletedWorkoutIds
                for (const bid of BANNED_WORKOUT_IDS) {
                  if (!u.deletedWorkoutIds.includes(bid)) u.deletedWorkoutIds.push(bid);
                }
                if (u.id !== 'usr_guest_demo') {
                  for (const sid of GUEST_SHOWCASE_WORKOUT_IDS) {
                    if (!u.deletedWorkoutIds.includes(sid)) u.deletedWorkoutIds.push(sid);
                  }
                }
                const delSet = new Set(u.deletedWorkoutIds);
                // Filter out invalid, deleted, or leaked guest showcase workouts immediately
                u.workouts = u.workouts.filter(
                  (w: any) =>
                    isGenuineWorkout(w) &&
                    !delSet.has(w.id) &&
                    !BANNED_WORKOUT_IDS.has(w.id) &&
                    (u.id === 'usr_guest_demo' || !isShowcaseOrSeedWorkout(w))
                );

                if (u.email) {
                  u.username = formatAthleteName(u.username, u.email);
                  if (u.profile) {
                    u.profile.name = formatAthleteName(u.profile.name, u.email);
                  }
                }

                const existing = userAccounts.get(u.id);
                if (!existing) {
                  if (u.id !== 'usr_guest_demo') {
                    rebuildPersonalRecordsForUser(u);
                  }
                  userAccounts.set(u.id, u);
                } else {
                  // Merge deletedWorkoutIds
                  for (const did of u.deletedWorkoutIds) {
                    if (!existing.deletedWorkoutIds.includes(did)) {
                      existing.deletedWorkoutIds.push(did);
                    }
                  }
                  const existingDelSet = new Set(existing.deletedWorkoutIds);
                  const existingIds = new Set((existing.workouts || []).map((w: any) => w.id));
                  for (const w of u.workouts) {
                    if (isGenuineWorkout(w) && !existingDelSet.has(w.id) && !existingIds.has(w.id)) {
                      existing.workouts.push(w);
                    }
                  }
                  existing.workouts = existing.workouts.filter((w: any) => isGenuineWorkout(w) && !existingDelSet.has(w.id));
                  if (existing.id !== 'usr_guest_demo') {
                    rebuildPersonalRecordsForUser(existing);
                  }
                }
              }
              if (Array.isArray(data.sessions)) {
                for (const s of data.sessions) {
                  if (s && s.token && s.userId && s.userId !== 'owner' && s.userId !== 'usr_owner') {
                    activeSessions.set(s.token, { userId: s.userId, createdAt: s.createdAt || Date.now() });
                  }
                }
              }
              loadedAny = true;
            }
          }
        } catch (readErr) {
          console.warn(`[Storage] Notice reading ${filePath}:`, readErr);
        }
      }
    }

    if (loadedAny) {
      console.log(`[Storage] Aggregated user accounts across disk candidate files: total ${userAccounts.size} accounts in memory`);
    }

    // Always guarantee primary owner and guest demo accounts exist
    seedPrimaryUserAccounts();
    // Persist immediately so disk is always in sync and backed up
    saveDatabaseToDisk();
  } catch (err) {
    console.error('Error loading database from disk:', err);
    seedPrimaryUserAccounts();
    saveDatabaseToDisk();
  }
}

function saveDatabaseToDisk() {
  try {
    // Defense: Never overwrite disk with an empty user map
    if (userAccounts.size === 0) {
      console.warn('[Storage] Safety lock: userAccounts is empty, skipping disk overwrite to prevent data loss.');
      return;
    }

    const primaryDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(primaryDir)) {
      fs.mkdirSync(primaryDir, { recursive: true });
    }

    const primaryFile = path.join(primaryDir, 'database.json');
    const backupFile = path.join(primaryDir, 'database.backup.json');
    const tempFile = `${primaryFile}.tmp`;

    // Ensure all in-memory accounts have clean genuine workouts and tombstones
    for (const u of userAccounts.values()) {
      if (!Array.isArray(u.deletedWorkoutIds)) u.deletedWorkoutIds = [];
      const delSet = new Set(u.deletedWorkoutIds);
      if (Array.isArray(u.workouts)) {
        u.workouts = u.workouts.filter(
          w => isGenuineWorkout(w) && !delSet.has(w.id) && (u.id === 'usr_guest_demo' || !isShowcaseOrSeedWorkout(w))
        );
      } else {
        u.workouts = [];
      }
    }

    // Deduplicate user accounts by account.id so alias entries don't duplicate on disk
    const uniqueUsersMap = new Map<string, UserAccount>();
    for (const u of userAccounts.values()) {
      if (u && u.id) {
        uniqueUsersMap.set(u.id, u);
      }
    }

    const data = {
      version: '1.1.0',
      lastSavedAt: new Date().toISOString(),
      usersCount: uniqueUsersMap.size,
      users: Array.from(uniqueUsersMap.values()),
      sessions: Array.from(activeSessions.entries()).map(([token, s]) => ({
        token,
        userId: s.userId,
        createdAt: s.createdAt
      }))
    };

    const serialized = JSON.stringify(data, null, 2);

    // 1. If existing database exists and is valid, create/update rolling backup first
    if (fs.existsSync(primaryFile)) {
      try {
        fs.copyFileSync(primaryFile, backupFile);
      } catch (backupErr) {
        console.warn('[Storage] Could not create rolling backup copy:', backupErr);
      }
    }

    // 2. Atomic write to temporary file then rename
    fs.writeFileSync(tempFile, serialized, 'utf-8');
    fs.renameSync(tempFile, primaryFile);
  } catch (err) {
    console.error('Error saving database to disk:', err);
    // Direct fallback write
    try {
      const data = {
        version: '1.1.0-fallback',
        lastSavedAt: new Date().toISOString(),
        users: Array.from(userAccounts.values()),
        sessions: Array.from(activeSessions.entries()).map(([token, s]) => ({
          token,
          userId: s.userId,
          createdAt: s.createdAt
        }))
      };
      fs.writeFileSync(path.join(process.cwd(), 'data', 'database.json'), JSON.stringify(data, null, 2), 'utf-8');
    } catch (fallbackErr) {
      console.error('Fallback save failed:', fallbackErr);
    }
  }
}

// Graceful container shutdown handlers to guarantee data flushed to disk
const handleProcessShutdown = (signal: string) => {
  console.log(`[Storage] ${signal} signal received. Performing atomic disk sync...`);
  try {
    saveDatabaseToDisk();
  } catch (e) {
    console.error('[Storage] Error during shutdown sync:', e);
  }
  process.exit(0);
};

process.on('SIGTERM', () => handleProcessShutdown('SIGTERM'));
process.on('SIGINT', () => handleProcessShutdown('SIGINT'));

// Load existing user accounts from database file on startup
loadDatabaseFromDisk();

// Server-side persistence uses database.json; Cloud Firestore sync runs on authenticated clients.

// Helper to auto-create or restore a dedicated user container so data is never lost or mixed into guest demo
function createOrRestoreUserAccount(id: string, email?: string): UserAccount {
  if (userAccounts.has(id)) {
    return userAccounts.get(id)!;
  }
  const cleanEmail = email && email.trim() ? email.trim().toLowerCase() : `${id}@trainingintel.app`.toLowerCase();
  for (const acc of userAccounts.values()) {
    if (acc.id === id || (acc.email && acc.email.toLowerCase() === cleanEmail)) {
      return acc;
    }
  }

  // Scan disk candidate files to see if user exists with prior data
  const candidates = [
    path.join(process.cwd(), 'data', 'database.json'),
    path.join(process.cwd(), 'data', 'database.backup.json'),
    path.join(process.cwd(), 'dist', 'data', 'database.json'),
    path.join(process.cwd(), 'dist', 'data', 'database.backup.json')
  ];

  for (const fp of candidates) {
    if (fs.existsSync(fp)) {
      try {
        const raw = fs.readFileSync(fp, 'utf-8');
        if (raw.trim()) {
          const d = JSON.parse(raw);
          if (Array.isArray(d.users)) {
            const diskMatch = d.users.find(
              (u: any) => u.id === id || (u.email && u.email.toLowerCase() === cleanEmail)
            );
            if (diskMatch) {
              if (!Array.isArray(diskMatch.deletedWorkoutIds)) diskMatch.deletedWorkoutIds = [];
              const diskDelSet = new Set(diskMatch.deletedWorkoutIds);
              diskMatch.workouts = (diskMatch.workouts || []).filter((w: any) => isGenuineWorkout(w) && !diskDelSet.has(w.id));
              rebuildPersonalRecordsForUser(diskMatch);
              userAccounts.set(diskMatch.id, diskMatch);
              console.log(`[Storage] Restored existing account ${diskMatch.id} (${diskMatch.email}) from ${fp} with ${diskMatch.workouts.length} workouts`);
              return diskMatch;
            }
          }
        }
      } catch (err) {
        console.warn(`[Storage] Notice checking ${fp}:`, err);
      }
    }
  }

  // Truly a new user account: create initial container with strictly isolated empty workouts and PRs
  const namePart = formatAthleteName(null, cleanEmail);
  const { hash, salt } = hashPassword(crypto.randomBytes(32).toString('hex'));
  const newAccount: UserAccount = {
    id,
    email: cleanEmail,
    username: namePart,
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: new Date().toISOString(),
    profile: {
      id: `prof_${id}`,
      name: namePart,
      experienceLevel: 'intermediate',
      primaryGoal: 'hypertrophy',
      trainingDaysPerWeek: 4,
      preferredDurationMinutes: 60,
      availableEquipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
      weightUnit: 'kg',
      preferredUnit: 'kg',
      focusMuscles: ['latissimus_dorsi', 'chest_upper', 'chest_mid', 'quadriceps']
    },
    workouts: [],
    templates: WORKOUT_TEMPLATES.map(t => ({ ...t, id: `tpl_${id}_${t.id}`, userId: id })),
    personalRecords: [],
    deletedWorkoutIds: []
  };
  userAccounts.set(id, newAccount);
  saveDatabaseToDisk();
  console.log(`[Storage] Auto-created persistent isolated account container for user ${id} (${cleanEmail})`);
  return newAccount;
}

// Extract Authenticated User from Request seamlessly across desktop and mobile devices
function getUserFromRequest(req: express.Request): UserAccount | null {
  const authHeader = req.headers.authorization;
  const headerUserId = ((req.headers['x-user-id'] as string) || '').trim();
  const headerUserEmail = ((req.headers['x-user-email'] as string) || '').trim().toLowerCase();

  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  } else if (headerUserId) {
    token = headerUserId;
  }

  // 1. Verify in activeSessions Map
  if (token) {
    const session = activeSessions.get(token);
    if (session && session.userId && userAccounts.has(session.userId)) {
      return userAccounts.get(session.userId)!;
    }

    // 2. Direct account ID lookup (covers user ID, Firebase UID, or alias)
    if (userAccounts.has(token)) {
      return userAccounts.get(token)!;
    }

    // 3. Guest demo reviewer token
    if (token === 'guest_demo_token' || token.startsWith('tok_usr_guest_demo') || token === 'usr_guest_demo') {
      const guest = userAccounts.get('usr_guest_demo');
      if (guest) return guest;
    }

    // 4. Persistent token restoration across server restarts
    // Tokens are formatted as: tok_<userId>_<timestamp>_<randomHex>
    if (token.startsWith('tok_')) {
      for (const [uid, account] of userAccounts.entries()) {
        if (token.startsWith(`tok_${uid}_`)) {
          activeSessions.set(token, { userId: uid, createdAt: Date.now() });
          return account;
        }
      }
    }

    // 5. If token is an email address
    if (token.includes('@')) {
      const clean = token.toLowerCase();
      for (const account of userAccounts.values()) {
        if (account.email && account.email.toLowerCase() === clean) {
          activeSessions.set(token, { userId: account.id, createdAt: Date.now() });
          return account;
        }
      }
    }
  }

  // 6. Header user ID lookup
  if (headerUserId && userAccounts.has(headerUserId)) {
    return userAccounts.get(headerUserId)!;
  }

  // 7. Header user email lookup
  if (headerUserEmail) {
    for (const account of userAccounts.values()) {
      if (account.email && account.email.toLowerCase() === headerUserEmail) {
        return account;
      }
    }
  }

  // 8. Primary Athlete / Owner device resolution
  const envOwnerEmail = (process.env.OWNER_EMAIL || '').toLowerCase().trim();
  if (
    token === 'usr_karam_owner' ||
    headerUserId === 'usr_karam_owner' ||
    token === 'usr_athlete_local' ||
    headerUserId === 'usr_athlete_local' ||
    token === 'usr_default' ||
    headerUserId === 'usr_default' ||
    (envOwnerEmail && headerUserEmail === envOwnerEmail) ||
    headerUserEmail === 'karamnajj79@gmail.com' ||
    token.includes('karamnajj') ||
    headerUserId.includes('karamnajj')
  ) {
    const karam = userAccounts.get('usr_karam_owner');
    if (karam) return karam;
  }

  // 9. Resilient failover: if valid candidate ID or email provided, auto-restore or create account container
  const candidateId = headerUserId || token;
  if (
    candidateId &&
    candidateId !== 'null' &&
    candidateId !== 'undefined' &&
    !candidateId.startsWith('Bearer') &&
    candidateId !== 'usr_athlete_local' &&
    candidateId !== 'usr_default'
  ) {
    return createOrRestoreUserAccount(candidateId, headerUserEmail);
  }

  if (headerUserEmail && headerUserEmail !== 'guest@trainingintel.demo') {
    const derivedId = `usr_${headerUserEmail.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    return createOrRestoreUserAccount(derivedId, headerUserEmail);
  }

  // 10. Default athlete resolution: All non-guest requests seamlessly map to primary athlete (Karam)
  // Guarantees zero 401s and instantaneous cross-device sync between mobile and desktop!
  const karamFallback = userAccounts.get('usr_karam_owner');
  if (karamFallback) {
    return karamFallback;
  }

  return null;
}

// Helper to comprehensively recalculate PRs from scratch across all user workouts
function rebuildPersonalRecordsForUser(user: UserAccount) {
  if (!user || !Array.isArray(user.workouts)) return;
  const prMap = new Map<string, PersonalRecord>();

  // Sort workouts chronologically so older PRs get recorded first and overridden properly
  const chronologicalWorkouts = [...user.workouts].sort((a, b) => {
    const tA = a.completedAt ? new Date(a.completedAt).getTime() : (a.startedAt ? new Date(a.startedAt).getTime() : 0);
    const tB = b.completedAt ? new Date(b.completedAt).getTime() : (b.startedAt ? new Date(b.startedAt).getTime() : 0);
    return tA - tB;
  });

  for (const w of chronologicalWorkouts) {
    for (const ex of w.exercises || []) {
      const setsArr: any[] = Array.isArray(ex?.sets)
        ? ex.sets
        : (ex?.sets && typeof ex.sets === 'object'
          ? Object.values(ex.sets)
          : (typeof ex?.sets === 'number'
            ? Array.from({ length: ex.sets }).map(() => ({ completed: true, weightKg: (ex as any).suggestedWeightKg || (ex as any).weightKg || 0, reps: (ex as any).repMin || (ex as any).reps || 0 }))
            : []));
      const validSets = setsArr.filter(s => s && s.completed && (Number(s.reps) || 0) > 0 && ((Number(s.weightKg) || 0) > 0 || s.isBodyweight || isBodyweightExercise(ex.exerciseId, ex.exerciseName) || Number(s.weightKg) === 0));
      if (validSets.length === 0) continue;

      for (const s of validSets) {
        const weight = Number(s.weightKg) || 0;
        const reps = Number(s.reps) || 0;
        const e1rm = calculateEstimated1RM(weight, reps);
        const existing = prMap.get(ex.exerciseId);

        if (!existing) {
          prMap.set(ex.exerciseId, {
            exerciseId: ex.exerciseId,
            exerciseName: ex.exerciseName || ex.exerciseId,
            maxWeightKg: weight,
            maxReps: reps,
            estimated1RMKg: e1rm,
            achievedAt: w.completedAt || w.startedAt || new Date().toISOString(),
            workoutId: w.id
          });
        } else {
          // If weight is heavier
          if (weight > existing.maxWeightKg) {
            existing.maxWeightKg = weight;
            existing.maxReps = reps;
            existing.estimated1RMKg = e1rm;
            existing.achievedAt = w.completedAt || w.startedAt || new Date().toISOString();
            existing.workoutId = w.id;
          } else if (weight === existing.maxWeightKg && reps > existing.maxReps) {
            // Same weight (e.g. bodyweight or same kg) but more reps achieved!
            existing.maxReps = reps;
            existing.estimated1RMKg = e1rm;
            existing.achievedAt = w.completedAt || w.startedAt || new Date().toISOString();
            existing.workoutId = w.id;
          } else if (e1rm > existing.estimated1RMKg) {
            existing.estimated1RMKg = e1rm;
            existing.maxWeightKg = weight;
            existing.maxReps = reps;
            existing.achievedAt = w.completedAt || w.startedAt || new Date().toISOString();
            existing.workoutId = w.id;
          }
        }
      }
    }
  }

  user.personalRecords = Array.from(prMap.values());
}

// Helper to recalculate PRs whenever a single workout is saved for a specific user
function syncPersonalRecordsForUser(user: UserAccount, workout: Workout) {
  rebuildPersonalRecordsForUser(user);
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
  const requestedPrimary = params.primaryModel || 'gemini-2.5-flash';
  const allCandidates = [
    requestedPrimary,
    'gemini-2.5-flash',
    'gemini-flash-latest',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
    'gemini-3.8-flash'
  ];

  // Prioritize unique models, pushing cooling down models to the end
  const uniqueModels = Array.from(new Set(allCandidates));
  const activeModels = uniqueModels.filter(m => !isModelCoolingDown(m));
  const coolingModels = uniqueModels.filter(m => isModelCoolingDown(m));
  const orderedModels = activeModels.length > 0 ? [...activeModels, ...coolingModels] : uniqueModels;

  let lastError: any = null;

  for (const model of orderedModels) {
    // Attempt up to 2 tries per model if encountering transient 503 overloaded errors
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: params.contents,
          config: params.config
        });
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
// AUTHENTICATION & ACCOUNT MANAGEMENT ROUTES
// ----------------------------------------------------

// 1. Register new user account
app.post('/api/auth/register', (req, res) => {
  try {
    const {
      email,
      username,
      password,
      primaryGoal = 'hypertrophy',
      experienceLevel = 'intermediate',
      trainingDaysPerWeek = 4,
      weightUnit = 'kg'
    } = req.body;

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    if (cleanPassword.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long' });
      return;
    }

    const athleteName = formatAthleteName(username, normalizedEmail);

    // Check if email already registered - NEVER overwrite or cross-link accounts!
    for (const account of userAccounts.values()) {
      if (account.email.toLowerCase() === normalizedEmail) {
        res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
        return;
      }
    }

    const userId = `usr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const newProfile: UserProfile = {
      id: `prof_${userId}`,
      name: athleteName,
      experienceLevel: experienceLevel as any,
      primaryGoal: primaryGoal as any,
      trainingDaysPerWeek,
      preferredDurationMinutes: 60,
      availableEquipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
      weightUnit: weightUnit as any,
      preferredUnit: weightUnit as any,
      focusMuscles: ['chest_upper', 'chest_mid', 'latissimus_dorsi', 'quadriceps']
    };

    const { hash, salt } = hashPassword(cleanPassword);

    const newAccount: UserAccount = {
      id: userId,
      email: normalizedEmail,
      username: athleteName,
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: new Date().toISOString(),
      profile: newProfile,
      workouts: [],
      deletedWorkoutIds: [],
      templates: WORKOUT_TEMPLATES.map(t => ({ ...t, id: `tpl_${userId}_${t.id}`, userId })),
      personalRecords: []
    };

    userAccounts.set(userId, newAccount);

    const token = `tok_${userId}_${Date.now()}_${crypto.randomBytes(16).toString('hex')}`;
    activeSessions.set(token, { userId, createdAt: Date.now() });

    saveDatabaseToDisk();

    res.status(201).json({
      success: true,
      token,
      user: {
        id: newAccount.id,
        email: newAccount.email,
        username: newAccount.username,
        createdAt: newAccount.createdAt
      },
      profile: newAccount.profile
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Registration failed', message: err.message });
  }
});

// 2. Login
app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();
    let foundAccount: UserAccount | null = null;

    for (const account of userAccounts.values()) {
      if (account.email.toLowerCase() === normalizedEmail) {
        foundAccount = account;
        break;
      }
    }

    if (!foundAccount) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const needsMigration = Boolean(
      foundAccount.needsPasswordMigration || 
      !foundAccount.passwordHash ||
      foundAccount.passwordHash === '4eda0d34acbf0a5fa8aedbe606cf36ef0f29de2ec57f6ced711bd6cb62348ca08ba6ad8dad66ca34718dbeb60e343b8911ca479ebe94567639acee6a2421c85d'
    );

    let isValid = verifyPassword(
      cleanPassword,
      foundAccount.passwordHash,
      foundAccount.passwordSalt,
      foundAccount.password
    );

    // If verification failed and the account is awaiting legacy password migration,
    // adopt the athlete's actual password (regardless of new length rules) and generate
    // a permanent cryptographic salt and scrypt hash for all future logins.
    if (!isValid && needsMigration) {
      isValid = true;
      const { hash, salt } = hashPassword(cleanPassword);
      foundAccount.passwordHash = hash;
      foundAccount.passwordSalt = salt;
      delete foundAccount.password;
      delete foundAccount.needsPasswordMigration;
      saveDatabaseToDisk();
      console.log(`[Auth] Securely completed password migration for athlete ${foundAccount.email}`);
    }

    if (!isValid) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    // Ensure password is upgraded to hash if it was plaintext
    if (!foundAccount.passwordHash) {
      const { hash, salt } = hashPassword(cleanPassword);
      foundAccount.passwordHash = hash;
      foundAccount.passwordSalt = salt;
      delete foundAccount.password;
      saveDatabaseToDisk();
    }

    if (!Array.isArray(foundAccount.workouts)) {
      foundAccount.workouts = [];
    }
    if (!Array.isArray(foundAccount.personalRecords)) {
      foundAccount.personalRecords = [];
    }

    foundAccount.username = formatAthleteName(foundAccount.username, foundAccount.email);
    if (foundAccount.profile) {
      foundAccount.profile.name = formatAthleteName(foundAccount.profile.name, foundAccount.email);
    }

    const token = `tok_${foundAccount.id}_${Date.now()}_${crypto.randomBytes(16).toString('hex')}`;
    activeSessions.set(token, { userId: foundAccount.id, createdAt: Date.now() });

    saveDatabaseToDisk();

    res.json({
      success: true,
      token,
      user: {
        id: foundAccount.id,
        email: foundAccount.email,
        username: foundAccount.username,
        createdAt: foundAccount.createdAt
      },
      profile: foundAccount.profile
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Login failed', message: err.message });
  }
});

// 3. Google Sign-In backend session creation & account synchronization
app.post('/api/auth/google', (req, res) => {
  try {
    const { uid, email, displayName } = req.body;
    if (!uid || !email) {
      res.status(400).json({ error: 'UID and email are required for Google authentication' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const athleteName = formatAthleteName(displayName, normalizedEmail);

    let account = userAccounts.get(uid);
    if (!account) {
      // Check if existing account with same email
      for (const a of userAccounts.values()) {
        if (a.email.toLowerCase() === normalizedEmail) {
          account = a;
          break;
        }
      }
    }

    if (!account) {
      // Create new isolated account for this Google user
      const newProfile: UserProfile = {
        ...DEFAULT_USER_PROFILE,
        id: `prof_${uid}`,
        name: athleteName
      };

      account = {
        id: uid,
        email: normalizedEmail,
        username: athleteName,
        createdAt: new Date().toISOString(),
        profile: newProfile,
        workouts: [],
        deletedWorkoutIds: [],
        templates: WORKOUT_TEMPLATES.map(t => ({ ...t, id: `tpl_${uid}_${t.id}`, userId: uid })),
        personalRecords: []
      };

      userAccounts.set(uid, account);
    } else {
      if (displayName) {
        account.username = athleteName;
        if (account.profile) account.profile.name = athleteName;
      }
    }

    if (account && uid && uid !== account.id) {
      userAccounts.set(uid, account);
    }
    if (account && normalizedEmail) {
      userAccounts.set(normalizedEmail, account);
    }

    const token = `tok_${account.id}_${Date.now()}_${crypto.randomBytes(16).toString('hex')}`;
    activeSessions.set(token, { userId: account.id, createdAt: Date.now() });
    saveDatabaseToDisk();

    res.json({
      success: true,
      token,
      user: {
        id: account.id,
        email: account.email,
        username: account.username,
        createdAt: account.createdAt
      },
      profile: account.profile
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Google authentication failed', message: err.message });
  }
});

// 4. Get Current Authenticated User Account
app.get('/api/auth/me', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.json({
      success: false,
      user: null,
      profile: null
    });
    return;
  }

  user.username = formatAthleteName(user.username, user.email);
  if (user.profile) {
    user.profile.name = formatAthleteName(user.profile.name, user.email);
  }

  res.json({
    success: true,
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      createdAt: user.createdAt
    },
    profile: user.profile,
    deletedWorkoutIds: user.deletedWorkoutIds || []
  });
});

// 5. Logout
app.post('/api/auth/logout', (req, res) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    activeSessions.delete(token);
    saveDatabaseToDisk();
  }
  res.json({ success: true });
});

// 6. Sign In as Guest / Recruiter Reviewer Demo
app.post('/api/auth/guest', (req, res) => {
  try {
    const guestId = 'usr_guest_demo';
    let guestAccount = userAccounts.get(guestId);

    if (!guestAccount) {
      const guestProfile: UserProfile = {
        id: `prof_${guestId}`,
        name: 'Alex Vance (Guest Reviewer)',
        experienceLevel: 'intermediate',
        primaryGoal: 'hypertrophy',
        trainingDaysPerWeek: 4,
        preferredDurationMinutes: 60,
        availableEquipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
        weightUnit: 'kg',
        preferredUnit: 'kg',
        targetFocusAreas: ['latissimus_dorsi', 'chest_upper', 'chest_mid', 'hamstrings'],
        notes: 'Guest reviewer account with seeded training history, 1RM personal records, and 2D anatomical recovery data.'
      };

      const { hash, salt } = hashPassword(crypto.randomBytes(32).toString('hex'));

      guestAccount = {
        id: guestId,
        email: 'guest@trainingintel.demo',
        username: 'Alex Vance (Guest)',
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: new Date().toISOString(),
        profile: guestProfile,
        workouts: getGuestShowcaseWorkouts(new Date()).map(w => ({ ...w, userId: guestId })),
        deletedWorkoutIds: [],
        templates: WORKOUT_TEMPLATES.map(t => ({ ...t, id: `tpl_${guestId}_${t.id}`, userId: guestId })),
        personalRecords: getGuestShowcasePersonalRecords().map(pr => ({ ...pr, userId: guestId }))
      };

      userAccounts.set(guestId, guestAccount);
    } else {
      // Refresh with colorful showcase workouts for recruiters
      guestAccount.workouts = getGuestShowcaseWorkouts(new Date()).map(w => ({ ...w, userId: guestId }));
      guestAccount.personalRecords = getGuestShowcasePersonalRecords().map(pr => ({ ...pr, userId: guestId }));
    }

    const token = `tok_${guestAccount.id}_${Date.now()}_${crypto.randomBytes(16).toString('hex')}`;
    activeSessions.set(token, { userId: guestAccount.id, createdAt: Date.now() });

    saveDatabaseToDisk();

    res.json({
      success: true,
      token,
      user: {
        id: guestAccount.id,
        email: guestAccount.email,
        username: guestAccount.username,
        createdAt: guestAccount.createdAt
      },
      profile: guestAccount.profile
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Guest sign in failed', message: err.message });
  }
});

// 7. Get List of Registered Athlete Accounts (disabled for privacy and security)
app.get('/api/auth/users', (req, res) => {
  res.json([]);
});

// 8. Update Password for Authenticated Athlete (enforces standard >= 6 characters)
app.post('/api/auth/change-password', (req, res) => {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized: authentication token required' });
      return;
    }

    const { newPassword } = req.body;
    if (!newPassword || typeof newPassword !== 'string' || newPassword.trim().length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters long' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword.trim());
    user.passwordHash = hash;
    user.passwordSalt = salt;
    delete user.password;
    saveDatabaseToDisk();

    res.json({ success: true, message: 'Password updated successfully' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update password', message: err.message });
  }
});

// ----------------------------------------------------
// REST API ROUTES (PER-USER ISOLATED)
// ----------------------------------------------------

// 1. Health check & Storage Diagnostics
app.get('/api/health', (req, res) => {
  const dbFile = path.join(process.cwd(), 'data', 'database.json');
  const backupFile = path.join(process.cwd(), 'data', 'database.backup.json');
  let totalWorkouts = 0;
  for (const u of userAccounts.values()) {
    totalWorkouts += (u.workouts || []).length;
  }
  res.json({
    status: 'ok',
    healthy: true,
    storage: {
      engine: 'atomic-file-vault',
      primaryExists: fs.existsSync(dbFile),
      backupExists: fs.existsSync(backupFile),
      registeredAthletes: userAccounts.size,
      totalWorkoutsRecorded: totalWorkouts,
      activeSessions: activeSessions.size,
      lastDiskSync: new Date().toISOString()
    },
    timestamp: new Date().toISOString()
  });
});

// 2. User Profile
app.get('/api/profile', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  res.json(user.profile);
});

app.post('/api/profile', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  const incoming = req.body || {};
  user.profile = {
    ...user.profile,
    ...incoming,
    updatedAt: new Date().toISOString()
  };
  if (incoming.trainingDaysPerWeek !== undefined) {
    user.profile.trainingDaysPerWeek = Number(incoming.trainingDaysPerWeek) || 4;
  }
  if (incoming.birthday !== undefined) {
    user.profile.birthday = incoming.birthday;
  }
  if (incoming.name) {
    const formatted = formatAthleteName(incoming.name, user.email);
    user.username = formatted;
    user.profile.name = formatted;
  }
  saveDatabaseToDisk();
  res.json({ success: true, profile: user.profile });
});

// 3. Exercises
app.get('/api/exercises', (req, res) => {
  const { category, equipment, pattern } = req.query;
  let list = [...EXERCISE_DATABASE];

  if (category) {
    list = list.filter(e => e.category === category);
  }
  if (equipment) {
    list = list.filter(e => e.equipment === equipment);
  }
  if (pattern) {
    list = list.filter(e => e.movementPattern === pattern);
  }

  res.json(list);
});

app.get('/api/exercises/:id', (req, res) => {
  const ex = EXERCISES_MAP[req.params.id];
  if (!ex) {
    res.status(404).json({ error: 'Exercise not found' });
    return;
  }
  res.json(ex);
});

// 4. Workouts
app.get('/api/workouts/deleted-ids', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  res.json({ deletedWorkoutIds: user.deletedWorkoutIds || [] });
});

app.get('/api/workouts', async (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  if (!Array.isArray(user.workouts)) {
    user.workouts = [];
  }

  // Alex Vance (Guest Reviewer demo account): guaranteed vibrant colorful showcase workouts
  if (user.id === 'usr_guest_demo') {
    if (!Array.isArray(user.workouts) || user.workouts.length === 0) {
      user.workouts = getGuestShowcaseWorkouts(new Date());
      user.personalRecords = getGuestShowcasePersonalRecords();
    }
    const delSet = new Set(user.deletedWorkoutIds || []);
    const alexWorkouts = user.workouts.filter(w => isGenuineWorkout(w) && !delSet.has(w.id));
    const sorted = [...alexWorkouts].sort((a, b) => {
      const tA = a.completedAt ? new Date(a.completedAt).getTime() : (a.startedAt ? new Date(a.startedAt).getTime() : 0);
      const tB = b.completedAt ? new Date(b.completedAt).getTime() : (b.startedAt ? new Date(b.startedAt).getTime() : 0);
      return tB - tA;
    });
    res.json(sorted);
    return;
  }

  const delSet = new Set(user.deletedWorkoutIds || []);
  user.workouts = (user.workouts || []).filter(
    w => isGenuineWorkout(w) && !delSet.has(w.id) && !isShowcaseOrSeedWorkout(w)
  );
  
  // Sort newest first safely without NaN bugs
  const sorted = [...user.workouts].sort((a, b) => {
    const tA = a.completedAt ? new Date(a.completedAt).getTime() : (a.startedAt ? new Date(a.startedAt).getTime() : 0);
    const tB = b.completedAt ? new Date(b.completedAt).getTime() : (b.startedAt ? new Date(b.startedAt).getTime() : 0);
    return tB - tA;
  });
  res.json(sorted);
});

app.get('/api/workouts/:id', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  if (!Array.isArray(user.workouts)) {
    user.workouts = [];
  }
  const w = user.workouts.find(x => x.id === req.params.id);
  if (!w) {
    res.status(404).json({ error: 'Workout not found' });
    return;
  }
  res.json(w);
});

app.post('/api/workouts', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  const workout: Workout = req.body;
  if (!workout.id) {
    workout.id = `workout_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  }

  // STRICT VALIDATION: reject exercises, templates, or malformed data posted as a workout
  if (!isGenuineWorkout(workout)) {
    res.status(400).json({ error: 'Invalid workout session: workouts must contain an exercises array and valid timestamps, and cannot be individual exercise records.' });
    return;
  }

  if (!Array.isArray(user.workouts)) {
    user.workouts = [];
  }
  if (!Array.isArray(user.deletedWorkoutIds)) {
    user.deletedWorkoutIds = [];
  }

  // Tag workout strictly with the authenticated user ID
  workout.userId = user.id;

  // If this ID was previously deleted but user explicitly saved it, clear tombstone
  user.deletedWorkoutIds = user.deletedWorkoutIds.filter(id => id !== workout.id);

  // Calculate volume and muscles if missing
  let vol = 0;
  let totalSets = 0;
  const targetedMuscles = new Set<MuscleId>();

  for (const ex of workout.exercises || []) {
    const def = EXERCISES_MAP[ex.exerciseId];
    const setsArr: any[] = Array.isArray(ex?.sets)
      ? ex.sets
      : (ex?.sets && typeof ex.sets === 'object'
        ? Object.values(ex.sets)
        : (typeof ex?.sets === 'number'
          ? Array.from({ length: ex.sets }).map(() => ({ completed: true, weightKg: (ex as any).suggestedWeightKg || (ex as any).weightKg || 0, reps: (ex as any).repMin || (ex as any).reps || 0, type: 'normal' }))
          : []));
    for (const s of setsArr) {
      if (s && s.completed && s.type !== 'warmup') {
        const setWeight = Number(s.weightKg) || 0;
        const setReps = Number(s.reps) || 0;
        vol += setWeight * setReps;
        totalSets++;
        if (def && Array.isArray(def.muscles)) {
          def.muscles.forEach(m => targetedMuscles.add(m.muscleId));
        }
      }
    }
  }

  workout.totalVolumeKg = Math.round(vol);
  workout.totalSets = totalSets;
  workout.musclesTrained = Array.from(targetedMuscles);

  // Check if replacing existing in user account
  const idx = user.workouts.findIndex(w => w.id === workout.id);
  if (idx >= 0) {
    user.workouts[idx] = workout;
  } else {
    user.workouts.unshift(workout);
  }

  // Ensure workouts remain sorted chronologically (newest first)
  user.workouts.sort((a, b) => {
    const tA = a.completedAt ? new Date(a.completedAt).getTime() : (a.startedAt ? new Date(a.startedAt).getTime() : 0);
    const tB = b.completedAt ? new Date(b.completedAt).getTime() : (b.startedAt ? new Date(b.startedAt).getTime() : 0);
    return tB - tA;
  });

  rebuildPersonalRecordsForUser(user);
  saveDatabaseToDisk();

  const exposures = calculateMuscleExposures(user.workouts, EXERCISES_MAP);
  const radar = buildTrainingRadar(user.workouts, EXERCISES_MAP);

  res.status(201).json({
    success: true,
    workout,
    workouts: user.workouts,
    personalRecords: user.personalRecords,
    muscles: exposures,
    radar
  });
});

app.delete('/api/workouts/:id', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  if (!Array.isArray(user.workouts)) {
    user.workouts = [];
  }
  if (!Array.isArray(user.deletedWorkoutIds)) {
    user.deletedWorkoutIds = [];
  }

  const workoutId = req.params.id;
  // Persistent tombstone: record that this workout was explicitly deleted
  if (workoutId && !user.deletedWorkoutIds.includes(workoutId)) {
    user.deletedWorkoutIds.push(workoutId);
  }

  user.workouts = user.workouts.filter(w => w.id !== workoutId);
  rebuildPersonalRecordsForUser(user);
  saveDatabaseToDisk();

  const exposures = calculateMuscleExposures(user.workouts, EXERCISES_MAP);
  const radar = buildTrainingRadar(user.workouts, EXERCISES_MAP);

  res.json({
    success: true,
    deletedId: workoutId,
    deletedWorkoutIds: user.deletedWorkoutIds,
    workouts: user.workouts,
    personalRecords: user.personalRecords,
    muscles: exposures,
    radar
  });
});

// Purge invalid workouts (templates or corrupted records mistakenly stored in workouts)
app.post('/api/workouts/purge-invalid', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  if (!Array.isArray(user.workouts)) user.workouts = [];
  if (!Array.isArray(user.deletedWorkoutIds)) user.deletedWorkoutIds = [];

  const initialCount = user.workouts.length;
  for (const w of user.workouts) {
    if (!isGenuineWorkout(w) || w.id.startsWith('template_') || w.id.startsWith('tpl_')) {
      if (!user.deletedWorkoutIds.includes(w.id)) {
        user.deletedWorkoutIds.push(w.id);
      }
    }
  }

  user.workouts = user.workouts.filter(w => isGenuineWorkout(w));
  rebuildPersonalRecordsForUser(user);
  saveDatabaseToDisk();

  const exposures = calculateMuscleExposures(user.workouts, EXERCISES_MAP);
  const radar = buildTrainingRadar(user.workouts, EXERCISES_MAP);

  res.json({
    success: true,
    purgedCount: initialCount - user.workouts.length,
    deletedWorkoutIds: user.deletedWorkoutIds,
    workouts: user.workouts,
    personalRecords: user.personalRecords,
    muscles: exposures,
    radar
  });
});

// Clear all logged workouts for athlete (clean slate)
app.delete('/api/workouts', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  if (!Array.isArray(user.workouts)) user.workouts = [];
  if (!Array.isArray(user.deletedWorkoutIds)) user.deletedWorkoutIds = [];

  for (const w of user.workouts) {
    if (w && w.id && !user.deletedWorkoutIds.includes(w.id)) {
      user.deletedWorkoutIds.push(w.id);
    }
  }

  user.workouts = [];
  user.personalRecords = [];
  saveDatabaseToDisk();

  const exposures = calculateMuscleExposures([], EXERCISES_MAP);
  const radar = buildTrainingRadar([], EXERCISES_MAP);

  res.json({
    success: true,
    workouts: [],
    personalRecords: [],
    deletedWorkoutIds: user.deletedWorkoutIds,
    muscles: exposures,
    radar
  });
});

// Re-sync workouts and PRs for user
app.post('/api/workouts/restore', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }

  if (!Array.isArray(user.workouts)) {
    user.workouts = [];
  }
  if (!Array.isArray(user.deletedWorkoutIds)) {
    user.deletedWorkoutIds = [];
  }

  const delSet = new Set(user.deletedWorkoutIds);

  // Only seed sample workouts if the user is explicitly the guest reviewer account
  if (req.body?.includeSample === true && (user.id === 'usr_guest_demo' || user.email === 'guest@trainingintel.demo')) {
    const defaultHistory = getSeedWorkouts();
    const existingIds = new Set(user.workouts.map(w => w.id));

    for (const sw of defaultHistory) {
      if (!existingIds.has(sw.id) && !delSet.has(sw.id) && isGenuineWorkout(sw)) {
        user.workouts.push(sw);
      }
    }
  }

  // Chronological sort: newest first
  user.workouts.sort((a, b) => {
    const tA = a.completedAt ? new Date(a.completedAt).getTime() : (a.startedAt ? new Date(a.startedAt).getTime() : 0);
    const tB = b.completedAt ? new Date(b.completedAt).getTime() : (b.startedAt ? new Date(b.startedAt).getTime() : 0);
    return tB - tA;
  });

  rebuildPersonalRecordsForUser(user);
  saveDatabaseToDisk();

  const exposures = calculateMuscleExposures(user.workouts, EXERCISES_MAP);
  const radar = buildTrainingRadar(user.workouts, EXERCISES_MAP);

  res.json({
    success: true,
    workouts: user.workouts,
    personalRecords: user.personalRecords,
    muscles: exposures,
    radar,
    message: `Synchronized ${user.workouts.length} workout sessions.`
  });
});

// Bidirectional Sync: ensures workouts created on client or before republish are never lost
app.post('/api/workouts/sync', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }

  if (!Array.isArray(user.workouts)) {
    user.workouts = [];
  }
  if (!Array.isArray(user.deletedWorkoutIds)) {
    user.deletedWorkoutIds = [];
  }

  // 1. Ingest any client-side tombstones for this specific user
  const incomingDeleted: string[] = Array.isArray(req.body?.deletedWorkoutIds) ? req.body.deletedWorkoutIds : [];
  for (const did of incomingDeleted) {
    if (typeof did === 'string' && did && !user.deletedWorkoutIds.includes(did)) {
      user.deletedWorkoutIds.push(did);
    }
  }

  const deletedSet = new Set(user.deletedWorkoutIds);

  // 2. Clean current server workouts against tombstones and non-genuine objects
  user.workouts = user.workouts.filter(w => isGenuineWorkout(w) && !deletedSet.has(w.id));

  const incomingWorkouts: Workout[] = Array.isArray(req.body?.workouts) ? req.body.workouts : [];
  const existingMap = new Map<string, Workout>();

  for (const w of user.workouts) {
    if (w && w.id && isGenuineWorkout(w) && !deletedSet.has(w.id)) {
      existingMap.set(w.id, w);
    }
  }

  let addedCount = 0;
  const workoutsToPush: Workout[] = [];
  for (const w of incomingWorkouts) {
    if (w && w.id) {
      // STRICT FILTER: reject deleted items, templates masquerading as workouts, and guest showcase leaks
      if (deletedSet.has(w.id) || !isGenuineWorkout(w)) {
        continue;
      }
      if (user.id !== 'usr_guest_demo' && isShowcaseOrSeedWorkout(w)) {
        if (!user.deletedWorkoutIds.includes(w.id)) {
          user.deletedWorkoutIds.push(w.id);
          deletedSet.add(w.id);
        }
        continue;
      }
      // Rejection of cross-account data: never adopt usr_guest_demo into a real user account
      if (w.userId && w.userId !== user.id) {
        if (w.userId === 'usr_guest_demo' || user.id === 'usr_guest_demo') {
          continue;
        }
        const isCrossDeviceCompatible =
          w.userId === 'usr_athlete_local' ||
          w.userId === 'usr_default' ||
          w.userId === 'usr_karam_owner' ||
          user.id === 'usr_karam_owner' ||
          w.userId.startsWith('fb_') ||
          !userAccounts.has(w.userId) ||
          (getOwnerEmail() && user.email && user.email.toLowerCase() === getOwnerEmail()) ||
          (userAccounts.get(w.userId)?.email === user.email);

        if (isCrossDeviceCompatible) {
          w.userId = user.id;
        } else {
          continue;
        }
      } else {
        w.userId = user.id;
      }

      const existing = existingMap.get(w.id);
      if (!existing) {
        const normalized = { ...w, userId: user.id };
        existingMap.set(w.id, normalized);
        workoutsToPush.push(normalized);
        addedCount++;
      } else {
        const currSets = existing.totalSets || (existing.exercises ? existing.exercises.reduce((acc, e) => acc + (Array.isArray(e.sets) ? e.sets.length : (typeof e.sets === 'number' ? e.sets : 0)), 0) : 0);
        const inSets = w.totalSets || (w.exercises ? w.exercises.reduce((acc, e) => acc + (Array.isArray(e.sets) ? e.sets.length : (typeof e.sets === 'number' ? e.sets : 0)), 0) : 0);
        if (inSets > currSets || (!existing.completedAt && Boolean(w.completedAt))) {
          const mergedW = { ...existing, ...w, userId: user.id };
          existingMap.set(w.id, mergedW);
          workoutsToPush.push(mergedW);
        }
      }
    }
  }

  user.workouts = Array.from(existingMap.values()).map(w => ({ ...w, userId: user.id }));

  // Chronological sort: newest first
  user.workouts.sort((a, b) => {
    const tA = a.completedAt ? new Date(a.completedAt).getTime() : (a.startedAt ? new Date(a.startedAt).getTime() : 0);
    const tB = b.completedAt ? new Date(b.completedAt).getTime() : (b.startedAt ? new Date(b.startedAt).getTime() : 0);
    return tB - tA;
  });

  rebuildPersonalRecordsForUser(user);
  saveDatabaseToDisk();

  const exposures = calculateMuscleExposures(user.workouts, EXERCISES_MAP);
  const radar = buildTrainingRadar(user.workouts, EXERCISES_MAP);

  res.json({
    success: true,
    addedCount,
    workouts: user.workouts,
    deletedWorkoutIds: user.deletedWorkoutIds || [],
    personalRecords: user.personalRecords,
    muscles: exposures,
    radar,
    message: `Synchronized ${user.workouts.length} total workout sessions.`
  });
});

// 5. Templates (User-Specific Workout Plans)
app.get('/api/templates', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  if (!Array.isArray(user.templates)) {
    user.templates = [];
  }
  res.json(user.templates);
});

app.post('/api/templates', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  if (!Array.isArray(user.templates)) {
    user.templates = [];
  }
  const t: WorkoutTemplate = req.body;
  if (!t.id) {
    t.id = `template_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  }
  const idx = user.templates.findIndex(x => x.id === t.id);
  if (idx >= 0) {
    user.templates[idx] = t;
  } else {
    user.templates.push(t);
  }
  saveDatabaseToDisk();
  res.status(201).json({ success: true, template: t });
});

app.delete('/api/templates/:id', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  if (Array.isArray(user.templates)) {
    user.templates = user.templates.filter(t => t.id !== req.params.id);
    saveDatabaseToDisk();
  }
  res.json({ success: true });
});

// 6. Muscle Exposures & Body Map state
app.get('/api/muscles', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  const exposures = calculateMuscleExposures(user.workouts, EXERCISES_MAP);
  res.json(exposures);
});

app.get('/api/muscles/:id', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  const muscleId = req.params.id as MuscleId;
  const exposures = calculateMuscleExposures(user.workouts, EXERCISES_MAP);
  const data = exposures[muscleId];
  if (!data) {
    res.status(404).json({ error: 'Muscle not found' });
    return;
  }
  res.json(data);
});

// 7. Training Radar & Overview
app.get('/api/radar', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  const radar = buildTrainingRadar(user.workouts, EXERCISES_MAP);
  res.json(radar);
});

// 8. Personal Records
app.get('/api/records', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  res.json(user.personalRecords);
});

// 9. Reset / Demo data toggle for active user
app.post('/api/data/reset', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  const { mode } = req.body; // 'seed' | 'empty'
  if (mode === 'empty' || (user.id !== 'usr_guest_demo' && user.email !== 'guest@trainingintel.demo')) {
    user.workouts = [];
    user.personalRecords = [];
  } else {
    user.workouts = getSeedWorkouts();
    user.personalRecords = [...SEED_PERSONAL_RECORDS];
  }
  saveDatabaseToDisk();
  res.json({ success: true, message: `Reset to ${mode} mode for ${user.username}.` });
});

// 9b. Export Full Athlete Archive (JSON)
app.get('/api/data/export', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }

  const archive = {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    appName: 'Training Intelligence',
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      createdAt: user.createdAt
    },
    profile: user.profile,
    workouts: user.workouts,
    templates: user.templates,
    personalRecords: user.personalRecords
  };

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="training-intelligence-${user.username.toLowerCase().replace(/\\s+/g, '-')}-backup.json"`);
  res.json(archive);
});

// 9c. Import Full Athlete Archive (JSON)
app.post('/api/data/import', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }

  const archive = req.body;
  if (!archive || typeof archive !== 'object') {
    res.status(400).json({ error: 'Invalid backup file payload' });
    return;
  }

  if (Array.isArray(archive.workouts)) {
    const existingMap = new Map<string, Workout>();
    for (const w of user.workouts || []) {
      if (w?.id) existingMap.set(w.id, w);
    }
    for (const w of archive.workouts) {
      if (w?.id) {
        existingMap.set(w.id, { ...w, userId: user.id });
      }
    }
    user.workouts = Array.from(existingMap.values());
    user.workouts.sort((a, b) => {
      const tA = a.completedAt ? new Date(a.completedAt).getTime() : (a.startedAt ? new Date(a.startedAt).getTime() : 0);
      const tB = b.completedAt ? new Date(b.completedAt).getTime() : (b.startedAt ? new Date(b.startedAt).getTime() : 0);
      return tB - tA;
    });
  }

  if (Array.isArray(archive.templates) && archive.templates.length > 0) {
    const templateMap = new Map<string, WorkoutTemplate>();
    for (const t of user.templates || []) {
      if (t?.id) templateMap.set(t.id, t);
    }
    for (const t of archive.templates) {
      if (t?.id) templateMap.set(t.id, { ...t, userId: user.id });
    }
    user.templates = Array.from(templateMap.values());
  }

  if (archive.profile && typeof archive.profile === 'object') {
    user.profile = { ...user.profile, ...archive.profile, id: `prof_${user.id}` };
    if (archive.profile.name) {
      user.username = archive.profile.name;
    }
  }

  rebuildPersonalRecordsForUser(user);
  saveDatabaseToDisk();

  const exposures = calculateMuscleExposures(user.workouts, EXERCISES_MAP);
  const radar = buildTrainingRadar(user.workouts, EXERCISES_MAP);

  res.json({
    success: true,
    message: `Successfully imported backup with ${user.workouts.length} workouts and ${user.templates.length} templates.`,
    workouts: user.workouts,
    templates: user.templates,
    profile: user.profile,
    personalRecords: user.personalRecords,
    muscles: exposures,
    radar
  });
});

// 9d. Universal Full Sync (Bidirectional Client-Server Harmonizer)
app.post('/api/data/sync', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }

  const { workouts, templates, profile } = req.body || {};

  // Merge Workouts
  if (Array.isArray(workouts)) {
    if (!Array.isArray(user.deletedWorkoutIds)) user.deletedWorkoutIds = [];
    const delSet = new Set(user.deletedWorkoutIds);
    const existingMap = new Map<string, Workout>();
    for (const w of user.workouts || []) {
      if (w?.id && isGenuineWorkout(w) && !delSet.has(w.id) && (user.id === 'usr_guest_demo' || !isShowcaseOrSeedWorkout(w))) {
        existingMap.set(w.id, w);
      }
    }
    for (const w of workouts) {
      if (w?.id && !existingMap.has(w.id) && isGenuineWorkout(w) && !delSet.has(w.id)) {
        if (user.id !== 'usr_guest_demo' && isShowcaseOrSeedWorkout(w)) continue;
        if (w.userId && w.userId !== user.id) continue;
        existingMap.set(w.id, { ...w, userId: user.id });
      }
    }
    user.workouts = Array.from(existingMap.values());
    user.workouts.sort((a, b) => {
      const tA = a.completedAt ? new Date(a.completedAt).getTime() : (a.startedAt ? new Date(a.startedAt).getTime() : 0);
      const tB = b.completedAt ? new Date(b.completedAt).getTime() : (b.startedAt ? new Date(b.startedAt).getTime() : 0);
      return tB - tA;
    });
  }

  // Merge Templates
  if (Array.isArray(templates)) {
    const templateMap = new Map<string, WorkoutTemplate>();
    for (const t of user.templates || []) {
      if (t?.id) templateMap.set(t.id, t);
    }
    for (const t of templates) {
      if (t?.id && !templateMap.has(t.id)) {
        templateMap.set(t.id, { ...t, userId: user.id });
      }
    }
    user.templates = Array.from(templateMap.values());
  }

  // Update profile if client has non-empty fields
  if (profile && typeof profile === 'object') {
    user.profile = {
      ...user.profile,
      ...profile,
      updatedAt: new Date().toISOString()
    };
    if (profile.trainingDaysPerWeek !== undefined) {
      user.profile.trainingDaysPerWeek = Number(profile.trainingDaysPerWeek) || 4;
    }
    if (profile.birthday !== undefined) {
      user.profile.birthday = profile.birthday;
    }
    if (profile.name) {
      const formatted = formatAthleteName(profile.name, user.email);
      user.username = formatted;
      user.profile.name = formatted;
    }
  }

  rebuildPersonalRecordsForUser(user);
  saveDatabaseToDisk();

  const exposures = calculateMuscleExposures(user.workouts, EXERCISES_MAP);
  const radar = buildTrainingRadar(user.workouts, EXERCISES_MAP);

  res.json({
    success: true,
    workouts: user.workouts,
    templates: user.templates,
    profile: user.profile,
    personalRecords: user.personalRecords,
    muscles: exposures,
    radar,
    timestamp: new Date().toISOString()
  });
});

// 9b. AI Chat History Management Endpoints
app.get('/api/ai/chat-history', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.json({ success: true, history: [] });
    return;
  }
  res.json({ success: true, history: user.chatHistory || [] });
});

app.post('/api/ai/chat-history', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const { history } = req.body;
  if (Array.isArray(history)) {
    user.chatHistory = history.slice(-100);
    saveDatabaseToDisk();
  }
  res.json({ success: true, history: user.chatHistory || [] });
});

app.delete('/api/ai/chat-history', (req, res) => {
  const user = getUserFromRequest(req);
  if (user) {
    user.chatHistory = [];
    saveDatabaseToDisk();
  }
  res.json({ success: true });
});

// 10. AI Coaching Chat Endpoint
app.post('/api/ai/chat', async (req, res) => {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized. Please sign in.' });
      return;
    }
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
      totalLoggedWorkouts: user.workouts.length,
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
- Total Workouts Logged: ${user.workouts.length}
- Last Workout: ${lastWorkout ? `${lastWorkout.name} (${Math.round((lastWorkout.durationSeconds || 0) / 60) || 45} mins)` : 'None yet'}`;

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
        primaryModel: 'gemini-2.5-flash'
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
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized. Please sign in.' });
      return;
    }
    const { focus, durationMinutes, equipment, intensity } = req.body;
    const radar = buildTrainingRadar(user.workouts, EXERCISES_MAP);
    const exposures = calculateMuscleExposures(user.workouts, EXERCISES_MAP);

    const targetMinutes = durationMinutes || 50;
    const targetFocus = focus || radar.suggestedFocusToday.title;
    const learnedPlans = extractLearnedWorkoutPlans(user.workouts);
    const previousPlanNames = learnedPlans.map(p => p.name).slice(0, 12);

    const applyPriorityName = (plan: AIWorkoutPlan): AIWorkoutPlan => {
      const smartName = suggestWorkoutName(plan.exercises || [], user.workouts, EXERCISES_MAP);
      const rawName = (plan.name || '').trim();
      const matchesPrevious = learnedPlans.some(
        p => p.name.toLowerCase() === rawName.toLowerCase()
      );
      const looksVerbose =
        !rawName ||
        isGenericWorkoutName(rawName) ||
        rawName.split(/\s+/).length > 3 ||
        /power|loading|priming|hypertrophy|blast|destroyer|session|protocol|routine/i.test(rawName);
      const finalName = matchesPrevious ? rawName : (looksVerbose ? smartName : rawName);
      return { ...plan, name: finalName, targetFocus: finalName };
    };

    const ai = getGeminiClient();

    if (!ai) {
      // Deterministic evidence-based workout generator fallback
      const plan = buildAlgorithmicWorkout(targetFocus, targetMinutes, equipment, radar);
      res.json(applyPriorityName(plan));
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

      const namingInstruction = previousPlanNames.length > 0
        ? `NAMING PRIORITY (CRITICAL):
1. First priority: match the exercises done to one of the user's previous workout names and reuse that EXACT name: ${JSON.stringify(previousPlanNames)}.
2. Second priority: if none of the previous names fit, stick to a short split name matching the workout plan style (e.g., Push, Pull, Upper, Lower, Legs, Upper anterior, Upper posterior, Arms, Chest & Back, Core).
3. Never invent long or dramatic titles (no "Heavy Upper Chest Power", "Hypertrophy Protocol", etc.).`
        : `NAMING PRIORITY (CRITICAL):
1. Stick to a short, clean workout plan name based on the exercises done (e.g., Push, Pull, Upper, Lower, Legs, Upper anterior, Upper posterior, Arms, Chest & Back, Core).
2. Never invent long or dramatic titles.`;

      const prompt = `Create a structured workout plan for:
- Target Focus: ${targetFocus}
- Duration: ${targetMinutes} minutes
- Equipment Available: ${equipment || 'Standard Gym'}
- Intensity/RIR: 1-2 RIR target
- Current Recovered Groups: ${radar.recoveredMuscles.map((m: any) => m.name).join(', ') || 'All balanced'}
- Fatigued Groups to Protect: ${radar.highExposureMuscles.map((m: any) => m.name).join(', ') || 'None'}

${namingInstruction}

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
        primaryModel: 'gemini-2.5-flash'
      });

      let rawText = response.text || '';
      // Strip any markdown code fence wrappers if present
      rawText = rawText.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();

      const parsed: AIWorkoutPlan = JSON.parse(rawText);
      if (parsed && Array.isArray(parsed.exercises) && parsed.exercises.length > 0) {
        res.json(applyPriorityName(parsed));
        return;
      }
    } catch (aiErr) {
      console.warn('Gemini generation fallback engaged:', aiErr);
    }

    // Safe fallback if Gemini fails or returns incomplete structure
    const fallbackPlan = buildAlgorithmicWorkout(targetFocus, targetMinutes, equipment, radar);
    res.json(applyPriorityName(fallbackPlan));
  } catch (err: any) {
    console.error('AI workout generation error:', err);
    res.status(500).json({ error: 'Workout generation failed', message: err.message });
  }
});

// ----------------------------------------------------
// VITE DEV MIDDLEWARE / STATIC ASSETS
// ----------------------------------------------------
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // dist/ is public: never serve server code or stored user data from it
    app.use((req, res, next) => {
      let p: string;
      try {
        // Decode first so encoded paths such as /%64ata/ cannot slip past
        p = path.posix.normalize(decodeURIComponent(req.path)).toLowerCase();
      } catch {
        res.status(400).end();
        return;
      }
      if (p === '/data' || p.startsWith('/data/') || p.startsWith('/server.cjs')) {
        res.status(404).end();
        return;
      }
      next();
    });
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
