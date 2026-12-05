# PassAm — API Documentation

PassAm exposes versioned, Zod-validated handlers under **`/api/v1/*`** alongside direct client AI/utility handlers under **`/api/*`**.

---

## 1. Conventions

### Authentication Guards (`src/lib/api/auth.ts`)
- **`requireStudentStrict()`**: Requires a verified Supabase Auth JWT user (`401 UNAUTHORIZED` otherwise). Demo mode cookies are rejected for persistent database mutations and server-scored attempts.
- **`requireStudentOrDemo(req)`**: Accepts either a Supabase JWT user or an active `passam_demo_session=true` cookie.
- **`requireAdminAuth()`**: Requires a verified Supabase user with `profiles.role === 'admin'` (`403 FORBIDDEN` otherwise).

### Standardized Error Envelope (`src/lib/api/errors.ts`)
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request payload",
    "details": [{ "path": "client_attempt_id", "message": "Invalid uuid" }]
  }
}
```
Supported error codes: `UNAUTHORIZED` (`401`), `FORBIDDEN` (`403`), `NOT_FOUND` (`404`), `VALIDATION_ERROR` (`422`), `RATE_LIMITED` (`429`), `QUOTA_EXCEEDED` (`429`), `SERVICE_UNAVAILABLE` (`503`), `INTERNAL_ERROR` (`500`).

### Cursor Pagination
List endpoints accept `?limit=20` (`1`–`50`) and `?cursor=<iso-or-position>`, returning `{ items: [...], nextCursor: string | null }`.

---

## 2. Versioned Endpoints (`/api/v1/*`)

### Health & Session
- **`GET /api/v1/health`** / **`HEAD /api/v1/health`**: Unauthenticated reachability probe used by Playwright CI and `connectivity.ts` before draining the offline outbox.
- **`POST /api/v1/auth/register`**, **`POST /api/v1/auth/login`**, **`POST /api/v1/auth/logout`**, **`GET /api/v1/auth/session`**: Auth lifecycle and role inspection (`{ authenticated, user, role }`).
- **`GET /api/v1/me`**, **`PATCH /api/v1/me`**: Read/update authenticated student's `profiles` row (`patchProfileSchema`: `track`, `university`, `class_level`, `target_exam`, `gpa_scale`, `current_gpa`, `target_gpa`, `timezone`, `low_data_mode`, `academic_goals`).

### Curriculum & Offline Study Notes
- **`GET /api/v1/subjects`**: List published subjects (filterable by track).
- **`GET /api/v1/subjects/:id/topics`**: List topics under a subject.
- **`GET /api/v1/resources`**: Paginated list of published resources.
- **`GET /api/v1/resources/:id`**: Fetch full Markdown note/metadata for offline caching in Dexie `resources`.

### Quizzes & Offline Packs
- **`GET /api/v1/quizzes`**: List published quizzes (and own drafts).
- **`POST /api/v1/quizzes`**: Create a quiz (`createQuizSchema`, `1`–`100` questions).
- **`GET /api/v1/quizzes/:id`**: Fetch quiz metadata + ordered questions. **Exam security**: omits `key` (`correct_option`, `sample_answer`, `explanation`) when `mode === 'exam'` for non-admin/non-owner students.
- **`GET /api/v1/quizzes/:id/offline-pack`**: Bundle versioned `OfflineQuizPack` payload for IndexedDB storage (withholds `question_keys` for `exam` mode).
- **`POST /api/v1/quizzes/generate`**: Generate structured AI practice/exam quiz (`generateQuizSchema`, `3`–`60` questions) using `AIProvider` + `increment_ai_usage` quota.
- **`POST /api/v1/quizzes/:id/publish`**: Publish, archive, or increment quiz version cleanly.

### Idempotent Quiz Attempts
- **`GET /api/v1/quiz-attempts`**: Cursor-paginated list of authenticated student's `quiz_attempts`.
- **`POST /api/v1/quiz-attempts`**: Submit one attempt (`submitAttemptSchema`). Calls `submit_quiz_attempt` Postgres RPC; returns **`201 Created`** on initial creation (`duplicate: false`) and **`200 OK`** on duplicate retry (`duplicate: true`) with the stored server score.
- **`POST /api/v1/quiz-attempts/batch`**: Accepts `{ attempts: [...] }` (`1`–`20` items). Invokes `submit_quiz_attempt` per item and returns per-item outcomes: `"created"`, `"duplicate"`, or `"rejected"`.

### AI Tutor (`/api/v1/ai/*`)
- **`POST /api/v1/ai/tutor`**: Streams tutor reply (`streamTutorWithFallback`), persists messages to `tutor_conversations`/`tutor_messages`, enforces daily quota (`increment_ai_usage`) and sliding-window rate limits.
- **`GET /api/v1/ai/tutor/conversations`**, **`GET/PATCH/DELETE /api/v1/ai/tutor/conversations/:id`**: Manage persisted tutor conversations.

### Study Plans & Analytics
- **`GET /api/v1/study-plans`**, **`POST /api/v1/study-plans`**: List or generate a deterministic study plan (`createStudyPlanSchema`) ranked by `topic_performance` weak topics.
- **`GET /api/v1/study-plans/:id`**, **`PATCH/DELETE /api/v1/study-plans/:id`**: Inspect or archive plan + scheduled sessions.
- **`PATCH /api/v1/study-plans/:id/sessions/:sessionId`**: Update session `status` (`scheduled`, `done`, `skipped`, `rescheduled`).
- **`GET /api/v1/study-plans/:id/export`**: Export RFC 5545 `text/calendar` `.ics` schedule with stable event `UID`s.
- **`GET /api/v1/analytics/summary`**: Overall accuracy, attempt count, study streak, cards mastered, weak-topic count.
- **`GET /api/v1/analytics/topics`**: Returns `topic_performance` and `daily_activity` rows scoped to caller RLS.

### Admin Content Studio (`/api/v1/admin/*`, `requireAdminAuth()`)
- **`GET /api/v1/admin/users`**, **`PATCH /api/v1/admin/users/:id`**: View profiles and toggle `role` (`student` \| `admin`) or `is_active` (`audit_logs` recorded).
- **`POST /api/v1/admin/subjects`**: Create curriculum subjects (`adminSubjectSchema`).
- **`POST/PATCH/DELETE /api/v1/admin/resources`**: Manage curriculum Markdown notes, PDFs, or links (`adminResourceSchema`).
- **`GET/POST /api/v1/admin/quizzes`**: List drafts/published quizzes or bulk-import questions via CSV (`adminCsvImportSchema`).
- **`GET /api/v1/admin/reports/overview`**: Aggregate counts (users, published quizzes, attempts, active subjects) for admin reports.

---

## 3. Core Interactive & Utility Routes (`/api/*`)

Used directly by the interactive Study Hub, Assessments, Search, Dashboard, and Health screens (`requireApiAuth` + Zod validation):
- `POST /api/chat` — Streaming Groq/Gemini AI tutor for `/study`.
- `POST /api/transcribe` — Deepgram `nova-2` speech-to-text for voice dictation.
- `POST /api/generate-flashcards` — Structured flashcard generation (`Gemini` + fallback).
- `POST /api/generate-exam` — Structured quiz / timed test / mixed exam generator.
- `POST /api/search` — Exa AI neural academic search filtered by material type.
- `POST /api/daily-reminder` — HTML-escaped progress digest preview rendered safely in `<iframe sandbox="" />`.
- `GET /api/health` — Database/app health latency probe used by `/profile`.
