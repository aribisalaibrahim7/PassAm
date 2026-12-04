import Dexie, { type Table } from "dexie";
import type { QuestionDifficulty, QuestionType, QuizMode, ResourceType } from "@/types/database";

export type OfflineAttemptStatus =
  | "in_progress"
  | "pending_sync"
  | "syncing"
  | "synced"
  | "rejected";

export interface OfflinePackQuestion {
  id: string;
  quiz_id: string;
  topic_id: string | null;
  type: QuestionType;
  prompt: string;
  options: string[];
  difficulty: QuestionDifficulty;
  position: number;
  key?: {
    correct_option: number | null;
    sample_answer: string | null;
    explanation: string;
  } | null;
}

export interface OfflineQuizPack {
  quizId: string;
  subjectId: string | null;
  version: number;
  downloadedAt: string;
  isLocalDraft?: boolean;
  quiz: {
    id: string;
    title: string;
    mode: QuizMode;
    duration_seconds: number | null;
    version: number;
  };
  questions: OfflinePackQuestion[];
}

export interface OfflineResourceItem {
  id: string;
  subjectId: string | null;
  topicId: string | null;
  title: string;
  type: ResourceType;
  contentMd: string | null;
  externalUrl: string | null;
  sizeBytes: number;
  downloadedAt: string;
}

export interface OfflineAttemptAnswer {
  question_id: string;
  selected_option: number | null;
  theory_answer: string | null;
  time_spent_ms: number;
}

export interface OfflineAttemptRecord {
  clientAttemptId: string;
  userId: string;
  quizId: string;
  quizTitle: string;
  mode: QuizMode;
  status: OfflineAttemptStatus;
  answers: Record<string, OfflineAttemptAnswer>;
  provisionalScore: number | null;
  serverScore: number | null;
  totalQuestions: number;
  percentage: number | null;
  grade: string | null;
  serverAttemptId: string | null;
  lastError: string | null;
  startedAt: string;
  submittedAt: string | null;
  updatedAt: string;
}

export interface OutboxEntry {
  clientAttemptId: string;
  userId: string;
  quizId: string;
  startedAt: string;
  submittedAt: string;
  answers: OfflineAttemptAnswer[];
  retryCount: number;
  nextRetryAt: number;
  lastError: string | null;
}

export interface MetaEntry {
  key: string;
  value: unknown;
}

export interface CachedUserIdentity {
  userId: string;
  email: string;
  name: string;
  isDemo: boolean;
  cachedAt: string;
}

class PassAmOfflineDB extends Dexie {
  packs!: Table<OfflineQuizPack, string>;
  resources!: Table<OfflineResourceItem, string>;
  attempts!: Table<OfflineAttemptRecord, string>;
  outbox!: Table<OutboxEntry, string>;
  meta!: Table<MetaEntry, string>;

  constructor() {
    super("passam_offline_v1");
    this.version(1).stores({
      packs: "quizId, subjectId, version, downloadedAt",
      resources: "id, subjectId, topicId, downloadedAt",
      attempts: "clientAttemptId, userId, quizId, status, updatedAt",
      outbox: "clientAttemptId, userId, nextRetryAt",
      meta: "key",
    });
  }
}

let dbInstance: PassAmOfflineDB | null = null;

export function getOfflineDb(): PassAmOfflineDB {
  if (typeof window === "undefined") {
    throw new Error("IndexedDB is only available in the browser.");
  }
  if (!dbInstance) {
    dbInstance = new PassAmOfflineDB();
  }
  return dbInstance;
}

export async function cacheUserIdentity(identity: CachedUserIdentity): Promise<void> {
  if (typeof window === "undefined") return;
  const db = getOfflineDb();
  await db.meta.put({ key: "last_user_identity", value: identity });
}

export async function getCachedUserIdentity(): Promise<CachedUserIdentity | null> {
  if (typeof window === "undefined") return null;
  const db = getOfflineDb();
  const row = await db.meta.get("last_user_identity");
  return (row?.value as CachedUserIdentity | undefined) ?? null;
}

export async function setMetaValue(key: string, value: unknown): Promise<void> {
  if (typeof window === "undefined") return;
  await getOfflineDb().meta.put({ key, value });
}

export async function getMetaValue<T>(key: string): Promise<T | null> {
  if (typeof window === "undefined") return null;
  const row = await getOfflineDb().meta.get(key);
  return (row?.value as T | undefined) ?? null;
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) {
    return false;
  }
  try {
    const persisted = await navigator.storage.persist();
    await setMetaValue("storage_persisted", persisted);
    return persisted;
  } catch {
    return false;
  }
}

export async function getOfflineStorageSummary() {
  if (typeof window === "undefined") {
    return {
      packsCount: 0,
      resourcesCount: 0,
      attemptsCount: 0,
      pendingOutboxCount: 0,
      usageBytes: 0,
      quotaBytes: 0,
      persisted: false,
    };
  }

  const db = getOfflineDb();
  const [packsCount, resourcesCount, attemptsCount, pendingOutboxCount] = await Promise.all([
    db.packs.count(),
    db.resources.count(),
    db.attempts.count(),
    db.outbox.count(),
  ]);

  let usageBytes = 0;
  let quotaBytes = 0;
  let persisted = false;

  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage ?? 0;
      quotaBytes = est.quota ?? 0;
    }
    if (navigator.storage?.persisted) {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    // Ignore unsupported StorageManager APIs
  }

  return {
    packsCount,
    resourcesCount,
    attemptsCount,
    pendingOutboxCount,
    usageBytes,
    quotaBytes,
    persisted,
  };
}
