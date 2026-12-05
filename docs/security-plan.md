# PassAm — Security Plan

## 1. Threat Model & Assets Protected

| Asset | Threat | Control Implemented |
|---|---|---|
| **Student PII & Academic History** | Cross-tenant read/write via tampered request parameters or client IDs | Default-deny PostgreSQL RLS (`auth.uid() = user_id`), server-derived identity via `supabase.auth.getUser()`. |
| **Exam Answer Keys (`question_keys`)** | Student inspects network payload or queries Supabase directly before exam ends | RLS blocks `SELECT` on `question_keys` when `quizzes.mode = 'exam'`; `/api/v1/quizzes/:id` and `/offline-pack` withhold keys for students; grading runs exclusively inside `submit_quiz_attempt` RPC. |
| **Client-Submitted Scores** | Malicious client posts inflated scores or replays attempts for duplicate credit | Server ignores client scores, grades objective questions server-side from `question_keys`, and enforces `UNIQUE (user_id, client_attempt_id)` with `ON CONFLICT DO NOTHING` + `SELECT` original attempt. |
| **Admin CMS (`/admin`)** | Privilege escalation or unauthorized content tampering | Triple enforcement: Next.js `src/proxy.ts` edge check, `requireAdminAuth()` in `/api/v1/admin/*`, `public.is_admin()` in RLS, plus self-update profile trigger/policy preventing `role` escalation and immutable `audit_logs`. |
| **AI & Third-Party API Keys** | Key leakage to browser or quota abuse | `GROQ_API_KEY`, `GEMINI_API_KEY`, `EXA_API_KEY`, `DEEPGRAM_API_KEY`, and `SUPABASE_SECRET_KEY` remain strictly server-side (never `NEXT_PUBLIC_`), paired with `ai_usage` daily quotas (`increment_ai_usage`) and sliding-window rate limiting (`checkRateLimit`). |
| **XSS, Math Injection & Open Redirects** | Malicious Markdown/HTML/LaTeX from AI or crafted `?next=` callback URLs | `AIResponseContent` runs `rehype-katex` with `trust: false`; daily email digests HTML-escape user values and render inside `<iframe sandbox="" />`; `/auth/callback` validates relative `next` redirects only. |
| **HTTP Header Bloat (`431`/`494`)** | Oversized cookies breaking Vercel edge requests | `src/proxy.ts` enforces `PURGE_THRESHOLD_BYTES = 10_000` with atomic dual `HttpOnly` + non-`HttpOnly` clearing and `/session-reset` recovery (`Cache-Control: no-store`). |

---

## 2. Database & Authentication Controls

1. **Row Level Security (`0001_phase2_core.sql` – `0003_phase5_admin_audit.sql`)**:
   - Enabled (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`) on all public tables (`profiles`, `subjects`, `topics`, `resources`, `quizzes`, `questions`, `question_keys`, `quiz_attempts`, `attempt_answers`, `tutor_conversations`, `tutor_messages`, `ai_usage`, `study_plans`, `study_sessions`, `audit_logs`, `recent_sessions`, `upcoming_events`, `chat_sessions`).
   - Analytics SQL views (`topic_performance`, `daily_activity`) use `WITH (security_invoker = on)` so caller RLS filters apply automatically.
2. **Cookie & Cache Headers (`next.config.ts`)**:
   - Global `X-Content-Type-Options: nosniff`.
   - Dynamic `/api/(.*)` sets `Cache-Control: no-store, max-age=0`; `sw.ts` routes `/api/*` with `NetworkOnly()` so authenticated responses are never cached in the service worker.
3. **Secret Hygiene**:
   - `.gitignore` excludes `.env*`; `.env.example` contains variable names only.
   - Git history verified free of committed `.env` files, `gsk_`, `AIzaSy`, or `sb_secret_` tokens.

---

## 3. Incident Response & Verification Cadence

- **Pre-merge CI Gate (`.github/workflows/ci.yml`)**: `tsc --noEmit`, `eslint`, `vitest run` (including `/api/v1` auth, `403 FORBIDDEN`, exam key withholding, and duplicate-retry contract assertions in `tests/integration/api-v1.test.ts`), `next build --webpack`, and Playwright E2E checks.
- **Database Verification Script (`supabase/tests/rls_and_idempotency.sql`)**: Verifies exam key hiding (`v_exam_keys = 0`), practice key visibility, student-to-student attempt isolation, and idempotent duplicate RPC behavior against live Postgres (`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_idempotency.sql`).
- **Key Rotation**: Rotate `GROQ_API_KEY`, `GEMINI_API_KEY`, `EXA_API_KEY`, `DEEPGRAM_API_KEY`, or `SUPABASE_SECRET_KEY` immediately in Vercel/Supabase settings if exposure is suspected, without altering client code.
