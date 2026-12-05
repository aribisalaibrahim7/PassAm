# PassAm — Product Requirements Document (PRD)

- **Product**: PassAm (Offline-First AI Study & Exam Prep PWA)
- **Target Geography**: Nigeria (`Africa/Lagos` / `WAT` primary; transferable across West Africa)
- **Supported Codebase Version**: Next.js 16 + Supabase PostgreSQL + Serwist + Dexie

---

## 1. Objectives & Success Metrics

### Primary Objectives
1. Enable students to download curated or AI-generated quiz packs and study notes online and revise/complete assessments completely offline without data loss.
2. Provide personalized, syllabus-aligned AI tutoring (text, plain-text file attachments, and compressed voice dictation) within predictable AI cost limits.
3. Convert assessment performance into actionable mastery analytics and deterministic study calendars.
4. Empower administrators and educators to curate subjects, import bulk question banks via CSV, review AI drafts, and publish versioned assessments.

### Key Metrics
- **Offline Reliability**: `0%` lost answers or duplicate attempt rows across offline reload/reopen/reconnect cycles (`UNIQUE (user_id, client_attempt_id)`).
- **Bundle Efficiency**: Text-first AI tutor + precached static shells (`< 50 KB` HTML shell per offline route).
- **Assessment Security**: `0` leaked `question_keys` rows when `quizzes.mode = 'exam'`.
- **Daily Active Consistency**: Streak maintenance, scheduled study session completion rate, and weak-topic remediation conversion.

---

## 2. User Roles & Capabilities

| Role | Access Scope |
|---|---|
| **University Student (`track = 'university'`)** | CGPA tracker (`4.0` / `5.0`), course-code AI tutoring, practice & timed exams, offline packs, deterministic study planner, analytics. |
| **Secondary / Exam-Prep Student (`track = 'exam_prep'`)** | Class level (`SS1`–`SS3`) + target exam (`WAEC`, `NECO`, `JAMB`), syllabus-aligned study packs, flashcards, past-question search, planner. |
| **Demo Visitor (`passam_demo_session`)** | One-tap client-sandboxed demo experience backed by `localStorage` and IndexedDB without exposing real user data or modifying production Postgres rows. |
| **Admin (`profiles.role = 'admin'`)** | Role-guarded `/admin` studio: manage users/roles/status, author subjects/topics/notes, bulk-import CSV questions, publish/version quizzes, inspect audit logs. |

---

## 3. Functional Requirements

### FR-1: Authentication, Tracks & Session Safety
- Email/password registration and login via Supabase Auth (`@supabase/ssr`), email verification resend, forgot-password reset flow, and validated relative `next` redirects.
- Dual-track onboarding metadata (`track`, `university` / school, `class_level`, `target_exam`, `gpa_scale`, `target_gpa`) persisted via database trigger `handle_new_user()`.
- Strict `< 10 KB` HTTP cookie header guard (`src/proxy.ts`) with `/session-reset` recovery to prevent Vercel HTTP `431`/`494` failures.

### FR-2: AI Study Hub (`/study`) & Assessments (`/assessments`)
- Streaming AI tutor backed by unified `AIProvider` (`groq` primary `llama-3.3-70b-versatile`, `gemini` fallback `gemini-2.5-flash`) with per-user daily quotas (`increment_ai_usage`, default `30` requests/day).
- Support plain-text file attachments (`.txt`, `.md`, `.csv`, `.json`), Deepgram `nova-2` speech-to-text (`/api/transcribe`), multi-session chat persistence (`tutor_conversations`, `tutor_messages`), and KaTeX + GFM Markdown rendering (`AIResponseContent`).
- Structured generation (`/api/generate-flashcards`, `/api/generate-exam`, `/api/v1/quizzes/generate`) producing 3D flashcards, objective quizzes, timed written tests, and mixed exams (60% objective / 40% theory).

### FR-3: Offline Packs, Quiz Runner & Idempotent Sync (`/quizzes`, `/take`, `/results`, `/library`)
- Download versioned curriculum quizzes (`/api/v1/quizzes/:id/offline-pack`) or Markdown study notes into Dexie (`passam_offline_v1`).
- Offline runner (`/take?quiz=<id>`) saves every answer immediately to IndexedDB (`attempts`), resumes in-progress attempts across reloads/tab close-reopen, enforces countdown timers in timed mode, and atomically writes completed submissions to `outbox`.
- Sync engine (`sync-engine.ts`) uses Web Locks (`navigator.locks`) + `HEAD /api/v1/health` probe + batch endpoint (`POST /api/v1/quiz-attempts/batch`, max `20` per batch) backed by `submit_quiz_attempt` RPC.
- Visible sync status pills: `In progress`, `Saved on device`, `Syncing`, `Synced`, and `Needs attention`.

### FR-4: Deterministic Study Planner & Analytics (`/study-plan`, `/analytics`)
- Deterministic scheduler (`scheduler.ts`) ranks topics using `topic_performance` accuracy and `exam_date` proximity, scheduling `study`, `weak_topic_revisit`, and `quiz_checkpoint` blocks in `Africa/Lagos`.
- Supports one-click status toggles (`scheduled`, `done`, `skipped`, `rescheduled`), RFC 5545 `.ics` export with stable `UID`s, Google Calendar quick-add, and print/PDF view.
- Analytics page displays summary KPIs, Recharts `Topic Accuracy (%)` bar chart, `Daily Activity & Score Trend` area chart, and weak-topic links directly into `/study` and `/quizzes` (with local fallback when offline/demo).

### FR-5: Academic Search & Admin Studio (`/resources`, `/admin`)
- Exa AI neural search (`/api/search`) categorized by *Past Questions*, *Textbooks*, *Video Tutorials*, and *Articles*, with offline bookmarking (`/library`).
- Role-guarded `/admin` studio for user management, subject/topic/resource CRUD, CSV bulk question import (`csv.ts`), draft review/publish/versioning, overview metrics, and `audit_logs`.

---

## 4. Non-Functional Requirements

- **Security**: Default-deny RLS across all tables; server-only AI/Exa/Deepgram/Supabase secret keys; HTML-escaped sandboxed email digests; Zod input validation + sliding-window rate limits on `/api/v1/*`.
- **Offline Availability**: Serwist precaches `/offline`, `/quizzes`, `/take`, `/results`, `/library`, `/study-plan`, `/analytics` plus static assets and ignores non-`_rsc` query parameters.
- **Privacy (NDPA 2023)**: Minimal profile collection suitable for secondary and university students; user-scoped data deletion via `ON DELETE CASCADE`.
