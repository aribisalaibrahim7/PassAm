import { getOfflineDb, type OutboxEntry } from "./db";

export async function getDueOutboxEntries(userId?: string, limit = 20): Promise<OutboxEntry[]> {
  const db = getOfflineDb();
  const now = Date.now();
  const rows = await db.outbox
    .where("nextRetryAt")
    .belowOrEqual(now)
    .toArray();

  const filtered = userId ? rows.filter((r) => r.userId === userId) : rows;
  return filtered.slice(0, limit);
}

export async function countPendingOutbox(userId?: string): Promise<number> {
  const db = getOfflineDb();
  if (!userId) return db.outbox.count();
  return db.outbox.where("userId").equals(userId).count();
}

export async function removeOutboxEntry(clientAttemptId: string): Promise<void> {
  const db = getOfflineDb();
  await db.outbox.delete(clientAttemptId);
}

export async function scheduleOutboxRetry(
  clientAttemptId: string,
  prevRetryCount: number,
  errorMsg: string,
  retryAfterMs?: number
): Promise<void> {
  const db = getOfflineDb();
  const nextRetryCount = prevRetryCount + 1;
  // Exponential backoff capped at 5 minutes + random jitter
  const backoff = Math.min(300_000, 2000 * Math.pow(2, prevRetryCount));
  const jitter = Math.floor(Math.random() * 1500);
  const delay = retryAfterMs && retryAfterMs > 0 ? retryAfterMs : backoff + jitter;

  await db.outbox.update(clientAttemptId, {
    retryCount: nextRetryCount,
    nextRetryAt: Date.now() + delay,
    lastError: errorMsg,
  });
}
