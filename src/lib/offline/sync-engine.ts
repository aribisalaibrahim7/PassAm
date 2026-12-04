import { createClient } from "@/utils/supabase/client";
import { probeServerReachability } from "./connectivity";
import { getCachedUserIdentity, getOfflineDb, setMetaValue } from "./db";
import {
  countPendingOutbox,
  getDueOutboxEntries,
  removeOutboxEntry,
  scheduleOutboxRetry,
} from "./outbox";

export interface SyncStatusSnapshot {
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  needsReauth: boolean;
}

type SyncListener = (snapshot: SyncStatusSnapshot) => void;

const listeners = new Set<SyncListener>();
let inMemoryLock = false;
let currentState: SyncStatusSnapshot = {
  isSyncing: false,
  pendingCount: 0,
  lastSyncedAt: null,
  lastError: null,
  needsReauth: false,
};

function notify(patch: Partial<SyncStatusSnapshot>) {
  currentState = { ...currentState, ...patch };
  listeners.forEach((fn) => fn(currentState));
}

export function getSyncStateSnapshot(): SyncStatusSnapshot {
  return currentState;
}

export function subscribeSyncState(listener: SyncListener): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

export async function refreshPendingCount(userId?: string): Promise<number> {
  if (typeof window === "undefined") return 0;
  try {
    const count = await countPendingOutbox(userId);
    notify({ pendingCount: count });
    return count;
  } catch {
    return 0;
  }
}

export async function registerBackgroundSync(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    };
    if (reg.sync) {
      await reg.sync.register("passam-attempt-sync");
    }
  } catch {
    // Background Sync not supported on this browser (e.g. Safari) — foreground triggers cover it
  }
}

async function runWithCrossTabLock<T>(fn: () => Promise<T>): Promise<T | null> {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request(
      "passam_sync_lock",
      { ifAvailable: true },
      async (lock) => {
        if (!lock) return null;
        return fn();
      }
    );
  }

  if (inMemoryLock) return null;
  inMemoryLock = true;
  try {
    return await fn();
  } finally {
    inMemoryLock = false;
  }
}

async function postBatchAttempts(
  entries: Awaited<ReturnType<typeof getDueOutboxEntries>>
): Promise<Response> {
  return fetch("/api/v1/quiz-attempts/batch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      attempts: entries.map((e) => ({
        client_attempt_id: e.clientAttemptId,
        quiz_id: e.quizId,
        started_at: e.startedAt,
        submitted_at: e.submittedAt,
        answers: e.answers,
      })),
    }),
  });
}

export async function syncNow(forceDue = false): Promise<void> {
  if (typeof window === "undefined") return;

  await runWithCrossTabLock(async () => {
    const db = getOfflineDb();

    // Determine active signed-in user (fall back to cached identity while offline)
    let activeUserId: string | undefined;
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      activeUserId = user?.id;
    } catch {
      const cached = await getCachedUserIdentity();
      activeUserId = cached && !cached.isDemo ? cached.userId : undefined;
    }

    if (!activeUserId) {
      await refreshPendingCount();
      return;
    }

    const totalPending = await countPendingOutbox(activeUserId);
    notify({ pendingCount: totalPending });
    if (totalPending === 0) return;

    const reachable = await probeServerReachability();
    if (!reachable) return;

    let dueEntries = forceDue
      ? (await db.outbox.where("userId").equals(activeUserId).toArray()).slice(0, 20)
      : await getDueOutboxEntries(activeUserId, 20);

    if (dueEntries.length === 0) return;

    notify({ isSyncing: true, lastError: null, needsReauth: false });

    try {
      // Mark attempts as syncing
      await Promise.all(
        dueEntries.map((entry) =>
          db.attempts.update(entry.clientAttemptId, {
            status: "syncing",
            updatedAt: new Date().toISOString(),
          })
        )
      );

      let res = await postBatchAttempts(dueEntries);

      // Handle expired session token by refreshing once
      if (res.status === 401) {
        try {
          const supabase = createClient();
          const { error: refreshErr } = await supabase.auth.refreshSession();
          if (!refreshErr) {
            res = await postBatchAttempts(dueEntries);
          }
        } catch {
          // Refresh failed
        }
      }

      if (res.status === 401) {
        await Promise.all(
          dueEntries.map((entry) =>
            db.attempts.update(entry.clientAttemptId, {
              status: "pending_sync",
              lastError: "Session expired. Sign in to finish syncing.",
            })
          )
        );
        notify({
          isSyncing: false,
          needsReauth: true,
          lastError: "Session expired. Please sign in to sync queued attempts.",
        });
        return;
      }

      if (res.status === 429 || res.status >= 500) {
        const retryHeader = Number(res.headers.get("Retry-After") ?? "0");
        const retryAfterMs =
          Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader * 1000 : undefined;
        const msg = `Server returned ${res.status}. Will retry automatically.`;
        await Promise.all(
          dueEntries.map(async (entry) => {
            await db.attempts.update(entry.clientAttemptId, {
              status: "pending_sync",
              lastError: msg,
            });
            await scheduleOutboxRetry(entry.clientAttemptId, entry.retryCount, msg, retryAfterMs);
          })
        );
        notify({ isSyncing: false, lastError: msg });
        return;
      }

      const payload = await res.json();
      if (!res.ok || !Array.isArray(payload?.results)) {
        const msg = payload?.error?.message || `Sync failed (${res.status})`;
        await Promise.all(
          dueEntries.map(async (entry) => {
            await db.attempts.update(entry.clientAttemptId, {
              status: "pending_sync",
              lastError: msg,
            });
            await scheduleOutboxRetry(entry.clientAttemptId, entry.retryCount, msg);
          })
        );
        notify({ isSyncing: false, lastError: msg });
        return;
      }

      for (const item of payload.results as Array<{
        client_attempt_id: string;
        status: "created" | "duplicate" | "rejected";
        error?: string;
        result?: {
          attempt_id: string;
          score: number;
          total: number;
          percentage: number;
          grade: string;
        };
      }>) {
        if (item.status === "created" || item.status === "duplicate") {
          await db.attempts.update(item.client_attempt_id, {
            status: "synced",
            serverAttemptId: item.result?.attempt_id ?? null,
            serverScore: item.result?.score ?? null,
            totalQuestions: item.result?.total ?? undefined,
            percentage: item.result?.percentage ?? null,
            grade: item.result?.grade ?? null,
            lastError: null,
            updatedAt: new Date().toISOString(),
          });
          await removeOutboxEntry(item.client_attempt_id);
        } else {
          await db.attempts.update(item.client_attempt_id, {
            status: "rejected",
            lastError: item.error ?? "Attempt rejected by server.",
            updatedAt: new Date().toISOString(),
          });
          await removeOutboxEntry(item.client_attempt_id);
        }
      }

      const nowIso = new Date().toISOString();
      await setMetaValue("last_synced_at", nowIso);
      const remaining = await countPendingOutbox(activeUserId);
      notify({
        isSyncing: false,
        pendingCount: remaining,
        lastSyncedAt: nowIso,
        lastError: null,
      });

      // Continue draining if more than 20 were queued
      if (remaining > 0) {
        dueEntries = await getDueOutboxEntries(activeUserId, 20);
        if (dueEntries.length > 0) {
          void syncNow();
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error while syncing.";
      await Promise.all(
        dueEntries.map(async (entry) => {
          await db.attempts.update(entry.clientAttemptId, {
            status: "pending_sync",
            lastError: msg,
          });
          await scheduleOutboxRetry(entry.clientAttemptId, entry.retryCount, msg);
        })
      );
      notify({ isSyncing: false, lastError: msg });
    }
  });
}

export function startSyncListeners(): () => void {
  if (typeof window === "undefined") return () => {};

  const handleOnline = () => {
    void syncNow(true);
  };
  const handleVisibility = () => {
    if (document.visibilityState === "visible") {
      void syncNow();
    }
  };
  const handleSwMessage = (event: MessageEvent) => {
    if (event.data?.type === "PASSAM_TRIGGER_SYNC") {
      void syncNow(true);
    }
  };

  window.addEventListener("online", handleOnline);
  document.addEventListener("visibilitychange", handleVisibility);
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", handleSwMessage);
  }

  // Initial sync check on mount
  void syncNow();

  return () => {
    window.removeEventListener("online", handleOnline);
    document.removeEventListener("visibilitychange", handleVisibility);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    }
  };
}
