# PassAm — MVP & Evolution Roadmap

This roadmap tracks PassAm strictly across three honest states: **Implemented**, **In Progress**, and **Planned**.

---

## 1. Implemented (Verified in Current Codebase)

### Milestone A — Core Portal, Auth & Security Hardening
- Next.js 16 App Router + TypeScript + dark glassmorphic UI (`src/app/globals.css`, responsive sidebar/mobile navigation).
- Supabase Auth (`@supabase/ssr`), dual-track registration (`university` / `exam_prep`), email confirmation, password reset, relative `next` redirect check, `< 10 KB` cookie header guard (`src/proxy.ts`), `/session-reset`, and 1-tap Demo Mode.
- Streaming Study Hub (`/study`) via Groq + plain-text attachments + Deepgram `nova-2` voice dictation + KaTeX/GFM `AIResponseContent`.
- Structured Assessments (`/assessments`: 3D flashcards, objective quizzes, timed written tests, mixed exams) + Exa AI Resource Search (`/resources`) + Dashboard streaks & `.ics`/Google Calendar events.

### Milestone B — Unified Backend (`/api/v1/*`), DB Migrations & AI Gateway
- Consolidated PostgreSQL migrations (`0001_phase2_core.sql` – `0004_student_learning_tracks.sql`) covering `profiles`, curriculum taxonomy, versioned `quizzes`, protected `question_keys`, idempotent `quiz_attempts` + `attempt_answers`, `ai_usage` quotas, and `audit_logs`.
- Unified `AIProvider` (`groq` + `gemini` fallback) and Zod-validated `/api/v1/*` endpoints with sliding-window rate limits and consistent error envelopes.

### Milestone C — Offline-First Engine (Serwist + Dexie + Sync)
- Serwist Service Worker (`src/app/sw.ts`, `next.config.ts`) precaching offline shells (`/offline`, `/quizzes`, `/take`, `/results`, `/library`, `/study-plan`, `/analytics`) with `_rsc`-safe query-string matching.
- Dexie (`passam_offline_v1`) stores, offline quiz runner (`/take`), results (`/results`), library (`/library`), Web Locks cross-tab sync (`sync-engine.ts`), and `submit_quiz_attempt` `ON CONFLICT DO NOTHING` + explicit `SELECT` fallback.

### Milestone D — Curriculum Seed, Deterministic Planner, Analytics & Admin CMS
- Starter University + WAEC/NECO/JAMB seed (`supabase/seed.sql`).
- Deterministic scheduler (`src/lib/planner/scheduler.ts`, `/study-plan`), RFC 5545 `.ics` export, SQL views (`topic_performance`, `daily_activity`), Recharts `/analytics` (with offline/demo local chart fallback).
- Role-guarded `/admin` studio (`proxy.ts` + `requireAdminAuth()` + `is_admin()` RLS), CSV question importer (`src/lib/admin/csv.ts`), draft publish/versioning, and audit trail.

### Milestone E — Testing, CI & Portfolio Documentation
- Vitest (`6` files, `18/18` passing), Playwright Chromium E2E (`7/7` passing including offline reload & tab close/reopen survival), GitHub Actions workflow (`.github/workflows/ci.yml`), real screenshots + looping `offline-sync.gif`, and SQL RLS/idempotency test (`supabase/tests/rls_and_idempotency.sql`).

---

## 2. In Progress (Pre-Public Launch Polish)

1. **Hosted Production Deployment**:
   - Provision production Vercel + Supabase (`eu-west-1` / `af-south-1`), run migrations + `seed.sql`, execute `supabase/tests/rls_and_idempotency.sql` against live Postgres, and publish the live demo URL in `README.md`.
2. **Production Audits**:
   - Run mobile Lighthouse (PWA installability, performance on throttled 3G) and WCAG 2.1 AA contrast/keyboard audit against the live deployment.

---

## 3. Planned (Post-MVP Growth & Monetization)

1. **Curriculum Scale-Up**: Full multi-year WAEC, NECO, JAMB, and university faculty past-question bundles with verified worked explanations.
2. **Naira Checkout & Exam Passes**: Paystack/Flutterwave integration for seasonal JAMB/WAEC Cram Passes and PassAm Plus higher AI quotas.
3. **B2B School & Tutorial Center Portal**: Multi-cohort classrooms, teacher assignments, and downloadable termly mastery CSV/PDF reports.
4. **Native Mobile Wrapper**: Capacitor/Trusted Web Activity (TWA) build for Google Play Store distribution in Nigeria.
