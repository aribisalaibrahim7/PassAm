# Offline-First Quiz & Sync Engine

## Data Guarantees

1. **Zero Data Loss During a Quiz**
   - Starting a quiz via `/take?quiz=<id>` calls `createOrResumeAttempt()`, creating an `in_progress` record in Dexie `attempts` with a UUID `clientAttemptId`.
   - Every option selection or theory edit triggers `saveAttemptAnswer()`, writing immediately to IndexedDB. Refreshing or reopening the browser restores the exact progress.
2. **Atomic Submission to Outbox**
   - Submitting runs inside a Dexie `rw` transaction (`attempts` + `outbox`):
     - Updates `attempts.status` to `pending_sync` (with provisional scoring for `practice` mode, or `null` for `exam` mode where keys stay server-side).
     - Enqueues the payload into `outbox` keyed by `clientAttemptId`.
3. **Idempotent Server Scoring (`submit_quiz_attempt`)**
   - `POST /api/v1/quiz-attempts/batch` invokes the `submit_quiz_attempt` Postgres RPC per item.
   - `quiz_attempts` enforces `UNIQUE (user_id, client_attempt_id)` with `INSERT ... ON CONFLICT (user_id, client_attempt_id) DO NOTHING RETURNING id`.
   - When a duplicate submission occurs (detected by the fast-path lookup or `v_attempt_id IS NULL` after `ON CONFLICT DO NOTHING`), the RPC explicitly queries `quiz_attempts` (`SELECT id, score, COALESCE(total_questions, total), percentage, grade`) and returns HTTP `200` with `duplicate: true` and the previously stored score—never overwriting the original attempt even across simultaneous tabs or flaky connections.
4. **Resilient Retry & Token Expiry Handling**
   - Sync runs on app mount, `online`, `visibilitychange`, Background Sync (`passam-attempt-sync`), and manual **Sync Now**.
   - On `401`, `sync-engine.ts` attempts a single `supabase.auth.refreshSession()` retry; if refresh fails, queued items remain safely in `outbox` and the UI prompts the user to sign in again.
   - On `429` or `5xx`, `outbox.ts` schedules exponential backoff with jitter (`min(300s, 2s * 2^retry) + jitter`) and respects `Retry-After`.
