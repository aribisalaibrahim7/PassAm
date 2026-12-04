<div align="center">

# PassAm

**AI-powered, offline-first learning & exam-prep platform for Nigerian students**

*Learn anywhere. Revise offline. Pass am.*

![Status](https://img.shields.io/badge/status-active_development-indigo)
![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_RLS-3ecf8e?logo=supabase&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-offline--first-5a0fc8)

[Current Capabilities](#current-capabilities-implemented-today) · [Target Architecture](#system-architecture) · [Offline Sync Design](#technical-challenge-offline-first-quizzes) · [Delivery Roadmap](#delivery-roadmap)

</div>

PassAm is an AI-powered Progressive Web App (PWA) designed for Nigerian **university students** and **secondary-school exam candidates (WAEC, NECO, JAMB)** operating under expensive mobile data and unreliable connectivity.

It combines **multi-modal AI tutoring and practice** (streaming chat, voice dictation, 3D flashcards, mixed objective/theory exams, and neural academic search) with a roadmap toward a full **offline-first architecture** (IndexedDB/Dexie packs, Serwist service worker caching, server-authoritative scoring, idempotent exactly-once attempt sync, deterministic study planning, analytics, and an admin content studio).

> **Project Status:** **Phase 1 Complete (Working AI Prototype & Core Portal).** Phases 2–6 below define the engineering roadmap to merge the full offline-first, server-scored, curriculum-backed architecture into this codebase.

---

## Table of contents

- [The problem & unified solution](#the-problem--unified-solution)
- [Current capabilities (implemented today)](#current-capabilities-implemented-today)
- [Target capabilities (merged platform vision)](#target-capabilities-merged-platform-vision)
- [Tech stack and trade-offs](#tech-stack-and-trade-offs)
- [System architecture](#system-architecture)
- [Unified data model](#unified-data-model)
- [API design & migration plan](#api-design--migration-plan)
- [Technical challenge: offline-first quizzes](#technical-challenge-offline-first-quizzes)
- [AI orchestration & low-data principles](#ai-orchestration--low-data-principles)
- [Study plans, analytics, calendar & admin](#study-plans-analytics-calendar--admin)
- [Security and privacy](#security-and-privacy)
- [Delivery roadmap](#delivery-roadmap)
- [Getting started](#getting-started)
- [Testing & deployment](#testing--deployment)

---

## The problem & unified solution

Many Nigerian students face four connected obstacles:

| Obstacle | Effect on learning | How PassAm addresses it |
|---|---|---|
| **Expensive mobile data** | Long online sessions drain data quickly, halting revision. | Text-first streaming AI, compressed voice input, and download-once offline study packs + quizzes. |
| **Scattered study materials** | Past questions, lecture notes, and textbooks are hard to find or paywalled. | Neural academic search (Exa AI) + curated syllabus packs saved locally for offline review. |
| **Passive revision** | Re-reading notes without testing fails to reveal weak topics. | 3D active-recall flashcards, objective quizzes, timed written tests, and topic mastery analytics. |
| **Limited personalised support** | Large classes leave questions unanswered and schedules unstructured. | 24/7 AI tutor tailored to learning archetype, plus a deterministic study planner with calendar export. |

### Who it's for

- **University students:** Track CGPA (4.0 & 5.0 scales), study course codes (e.g. `CSC 301`, `MTH 201`), generate flashcards/mock exams, and search past papers.
- **Secondary-school exam candidates:** Structured syllabus prep for **WAEC, NECO, and JAMB** with downloadable offline packs (Phases 3–4).
- **Admins & content managers:** Curate subjects, topics, and question banks, review AI-generated drafts, and monitor usage reports (Phase 5).

---

## Current capabilities (implemented today)

Everything listed below is live in the current codebase (`src/`):

| Area | Implemented feature | Location |
|---|---|---|
| **Auth & Demo Mode** | Email/password sign-up & login via Supabase Auth (`@supabase/ssr`), email verification callback, route protection via Next.js 16 `proxy.ts`, plus 1-tap **Demo Mode** (`passam_demo_session`) with cookie-size guard (`< 10 KB`) and `/session-reset` recovery. | `src/proxy.ts`, `src/utils/supabase/`, `src/utils/cookies.ts`, `src/app/login/`, `src/app/auth/callback/` |
| **Study Hub (AI Tutor)** | Real-time streaming AI chat powered by **Groq** (`llama-3.3-70b-versatile`), multi-session CRUD (Supabase `chat_sessions` + `localStorage`), `?session=` deep-linking, plain-text file attachment reading (`.txt`, `.md`, `.csv`, `.json`), and learning-archetype system prompt personalization. | `src/app/study/page.tsx`, `src/app/api/chat/route.ts` |
| **Voice Dictation** | Browser `MediaRecorder` voice capture transcribed via **Deepgram** (`nova-2`) with demo fallback. | `src/app/study/page.tsx`, `src/app/api/transcribe/route.ts` |
| **Assessments & Flashcards** | **Gemini 2.5 Flash** structured generation (`generateObject` + Zod) for 3D-flipping **Flashcards**, **Objective Quizzes**, **Timed Written Tests** (auto-submit countdown), and **Mixed Exams** (60% objective / 40% theory with self-grading & AI explanations), logged to `quiz_attempts`. | `src/app/assessments/page.tsx`, `src/app/api/generate-exam/route.ts`, `src/app/api/generate-flashcards/route.ts` |
| **Resource Library** | **Exa AI** neural search filtered by *Past Questions*, *Textbooks*, *Video Tutorials*, and *Articles*, with `localStorage` **Saved Offline** bookmarking. | `src/app/resources/page.tsx`, `src/app/api/search/route.ts` |
| **Diagnostic Survey** | 5-question learning-style diagnostic assigning an archetype (*Strategic System Reader*, *Auditory Content Analyst*, *Practical Engineering Mind*, *Interactive Resource Planner*) and study strategy. | `src/app/survey/page.tsx` |
| **Dashboard & Calendar** | GPA vs. Target tracker, daily calendar streak engine, 7-day consistency chart, upcoming events scheduler with **`.ics` download** and **Add to Google Calendar**, browser push notifications, sandboxed **Daily Progress Email** HTML preview, and PWA install prompt. | `src/app/dashboard/dashboard-client.tsx`, `src/utils/streak.ts`, `src/app/api/daily-reminder/route.ts` |
| **Profile & Settings** | Editable university/GPA profile, persisted academic goals, network preference toggles, real `/api/health` round-trip latency test, and local cache stats/sync/purge controls. | `src/app/profile/`, `src/app/api/health/route.ts` |

---

## Target capabilities (merged platform vision)

To evolve PassAm from an online AI prototype into a resilient, production-grade offline-first platform, the following capabilities from the architecture brief are being merged in:

1. **True Offline-First Quiz & Note Engine:** Migrate from `next-pwa` + `localStorage` to **Serwist (`sw.ts`)** + **Dexie (IndexedDB)** so students can download versioned subject/quiz packs and complete full quizzes in airplane mode.
2. **Server-Authoritative Scoring & Idempotent Sync:** Move answer keys server-side (`question_keys` withheld in exam mode), attach device-generated `client_attempt_id` UUIDs, and sync queued attempts via an outbox + Postgres `submit_quiz_attempt` RPC with `ON CONFLICT DO NOTHING`.
3. **Unified Multi-Provider AI Gateway:** Combine Groq (primary low-latency) and Gemini (structured generation + automatic fallback on timeout/`429`/`5xx`), enforce per-user daily quotas (`ai_usage`), and cache per-question explanations for offline review.
4. **Curated Curriculum + Neural Search:** Pair curated WAEC/NECO/JAMB and University `subjects`/`topics`/`resources` in Supabase with live Exa AI discovery.
5. **Deterministic Weekly Study Planner & SQL Analytics:** Build a tested scheduling engine fed by SQL mastery views (`topic_performance`, `daily_activity`), Recharts progress visualizations, and printable/PDF + `.ics` exports.
6. **Admin CMS & Audit Logging:** Role-guarded `/admin` studio for managing users, subjects, CSV question imports, and reviewing/publishing AI-generated quiz drafts.
7. **Automated Verification:** Vitest (unit + RLS/idempotency integration tests), Playwright E2E offline scenarios (`context.setOffline(true)`), and GitHub Actions CI.

---

## Tech stack and trade-offs

| Layer | Current | Target (Merged) | Why & Trade-off |
|---|---|---|---|
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4 | Same + Recharts for mastery charts | Single typed codebase. SSR pages aren't offline-safe by default, so offline-critical views read from IndexedDB client shells. |
| **Backend** | Next.js Route Handlers (`/api/*`) + Zod | Versioned `/api/v1/*` with shared Zod envelopes & rate limiting | Co-located with UI, zero separate backend to manage; keep handlers fast, stream AI replies, push heavy scoring/analytics into SQL. |
| **Database** | Supabase PostgreSQL (4 tables in `schema.sql`, RLS) | Supabase PostgreSQL (15 tables, `supabase/migrations/`, SQL views, RPCs, Storage) | Foreign keys, atomic transactions, unique constraints for idempotency, and RLS enforcement. |
| **Auth** | Supabase Auth + Demo Mode cookie | Supabase Auth (`student` / `admin` roles in `profiles`) + gated Demo Mode | Seamless JWT integration with RLS; offline token expiry handled by reading cached identity and refreshing at sync time. |
| **AI & Search** | `@ai-sdk/groq`, `@ai-sdk/google`, `@deepgram/sdk`, `exa-js` | Unified `AIProvider` (`groq` + `gemini` fallback), `ai_usage` quotas, Deepgram STT, Exa search | Best-of-breed speed (Groq), structured JSON (Gemini), voice (Deepgram), and web retrieval (Exa); protected by server-side keys and daily quotas. |
| **Offline / PWA** | `next-pwa` + `localStorage` | **Serwist** (`sw.ts`) + **Dexie** (IndexedDB) + Web Locks sync engine | Structured storage for packs/outbox beyond `localStorage` limits; requires webpack build flag (`next build --webpack`) for Serwist/PWA. |
| **Testing & CI** | Manual checks | **Vitest** + **Playwright** + **Supabase CLI** + **GitHub Actions** | Proves idempotency, RLS isolation, and offline-to-online sync automatically on every PR. |

---

## System architecture

```mermaid
flowchart LR
    subgraph Device["Student device (installed PWA)"]
        UI["Next.js 16 UI<br/>React 19 & Tailwind v4"]
        SW["Service worker (Serwist)<br/>App shell & static assets"]
        IDB[("IndexedDB (Dexie)<br/>packs, resources, attempts, outbox")]
        SYNC["Sync engine<br/>Web Locks + backoff"]
        UI <--> IDB
        UI <--> SW
        SYNC <--> IDB
    end

    subgraph Vercel["Vercel"]
        API["Route Handlers<br/>/api/* -> /api/v1/*"]
    end

    subgraph Supabase["Supabase"]
        AUTH["Auth (JWT + RLS)"]
        PG[("PostgreSQL<br/>RLS + RPC + Views")]
        STORE["Storage (PDFs & Notes)"]
    end

    subgraph Providers["Server-side AI & Search"]
        GROQ["Groq (Llama 3.3)"]
        GEMINI["Gemini 2.5 Flash"]
        DG["Deepgram (Nova-2 STT)"]
        EXA["Exa AI (Neural Search)"]
    end

    UI -->|"online requests"| API
    SYNC -->|"idempotent batches"| API
    UI -->|"sign in"| AUTH
    API --> PG
    API --> AUTH
    API --> STORE
    API --> GROQ
    API --> GEMINI
    API --> DG
    API --> EXA
```

### Core architectural principles

1. **The server is the source of truth for scores:** Practice mode gives instant local feedback; exam mode withholds `question_keys` and scores authoritatively on the server.
2. **Idempotent writes:** Every quiz attempt carries a device-generated `client_attempt_id` UUID enforced by a Postgres `UNIQUE (user_id, client_attempt_id)` constraint.
3. **Immutable published quizzes:** Editing a published quiz creates a new version so historical attempts always match the exact questions taken.
4. **Provider-agnostic AI:** Chat and structured generation sit behind one `AIProvider` interface with automatic fallback and per-user daily quotas.
5. **Deterministic planner, AI explanation:** Study schedules are computed by tested code; the LLM only explains concepts and rationales.

---

## Unified data model

The current `schema.sql` has 4 user tables (`quiz_attempts`, `recent_sessions`, `upcoming_events`, `chat_sessions`). Over Phases 2–5, migrations will expand this into the full relational schema:

```mermaid
erDiagram
    PROFILES ||--o{ QUIZ_ATTEMPTS : makes
    PROFILES ||--o{ STUDY_PLANS : owns
    PROFILES ||--o{ TUTOR_CONVERSATIONS : starts
    PROFILES ||--o{ AI_USAGE : tracks
    SUBJECTS ||--o{ TOPICS : contains
    SUBJECTS ||--o{ QUIZZES : groups
    SUBJECTS ||--o{ RESOURCES : groups
    TOPICS ||--o{ QUESTIONS : tags
    QUIZZES ||--|{ QUESTIONS : contains
    QUESTIONS ||--|| QUESTION_KEYS : "has answer key"
    QUIZZES ||--o{ QUIZ_ATTEMPTS : "taken as"
    QUIZ_ATTEMPTS ||--|{ ATTEMPT_ANSWERS : records
    QUESTIONS ||--o{ ATTEMPT_ANSWERS : "answered in"
    STUDY_PLANS ||--o{ STUDY_SESSIONS : schedules
    TUTOR_CONVERSATIONS ||--o{ TUTOR_MESSAGES : contains
```

| Table | Role | Status |
|---|---|---|
| `quiz_attempts` | Submitted quiz/test/exam attempts (expanding with `client_attempt_id`, `quiz_id`, `started_at`, `submitted_at`, `received_at`, unique constraint) | **Exists (v1)** -> Upgrade in Phase 2 |
| `chat_sessions` / `tutor_conversations` & `tutor_messages` | AI tutor conversation history & token/provider metadata | **Exists (`chat_sessions`)** -> Expand in Phase 2 |
| `upcoming_events` / `study_plans` & `study_sessions` | Scheduled study blocks, exams, and deterministic weekly plans | **Exists (`upcoming_events`)** -> Expand in Phase 4 |
| `recent_sessions` | Activity feed for consistency tracking | **Exists (v1)** |
| `profiles` | Student/admin metadata (`track`: university vs. WAEC/NECO/JAMB, `university`/`class_level`, `gpa_scale`, `target_gpa`/`target_exam`, `timezone`, `role`, `low_data_mode`) | **Planned (Phase 2)** |
| `subjects`, `topics`, `resources` | Curated curriculum taxonomy & offline-downloadable Markdown/PDF resources | **Planned (Phase 2/4)** |
| `quizzes`, `questions`, `question_keys`, `attempt_answers` | Versioned quizzes, protected answer keys, and per-question answer logs | **Planned (Phase 2)** |
| `ai_usage`, `audit_logs` | Daily AI quota tracking and admin audit trail | **Planned (Phase 2/5)** |

---

## API design & migration plan

Current endpoints live under `/api/*` (`/api/chat`, `/api/generate-exam`, `/api/generate-flashcards`, `/api/search`, `/api/transcribe`, `/api/daily-reminder`, `/api/health`) and require a valid Supabase session or demo cookie via `requireApiAuth()`.

In **Phase 2**, endpoints will standardize under `/api/v1/*` with consistent Zod validation, cursor pagination (`?limit=20&cursor=...`), rate limiting, and unified error envelopes (`{ error: { code, message, details } }`):

| Group | Target endpoints (`/api/v1/*`) | Current equivalent |
|---|---|---|
| **Auth & Profile** | `POST /auth/register`, `/login`, `/logout`, `GET /auth/session`, `GET /auth/callback`, `GET, PATCH /me` | Supabase client + `/auth/callback` |
| **Curriculum & Resources** | `GET /subjects`, `GET /subjects/:id/topics`, `GET /resources`, `GET /resources/:id`, `POST /resources/search` | `POST /api/search` (Exa AI) |
| **Quizzes & Flashcards** | `GET /quizzes`, `GET /quizzes/:id`, `GET /quizzes/:id/offline-pack`, `POST /quizzes/generate`, `POST /quizzes`, `POST /quizzes/:id/publish` | `POST /api/generate-exam`, `POST /api/generate-flashcards` |
| **Attempts (Idempotent)** | `POST /quiz-attempts`, `POST /quiz-attempts/batch`, `GET /quiz-attempts`, `GET /quiz-attempts/:id` | Client insert to `quiz_attempts` |
| **AI Tutor & Voice** | `POST /ai/tutor`, `GET /ai/tutor/conversations`, `POST /ai/transcribe` | `POST /api/chat`, `POST /api/transcribe` |
| **Planner & Analytics** | `POST /study-plans`, `GET /study-plans`, `PATCH /study-plans/:id/sessions/:sid`, `GET /study-plans/:id/export?format=ics`, `GET /analytics/summary`, `GET /analytics/topics` | Client `upcoming_events` + `.ics` generator |
| **Admin & System** | `GET/PATCH /admin/users`, `POST/PATCH/DELETE /admin/resources`, `GET /admin/reports/overview`, `GET/HEAD /health` | `GET /api/health` |

---

## Technical challenge: offline-first quizzes

**Requirement:** A student can download a quiz pack, enable airplane mode, complete the quiz, close/reopen the app without losing progress, and automatically sync the attempt **exactly once** when connectivity returns.

### Guarantees & lifecycle

1. **No data loss:** Every answer writes immediately to IndexedDB (`dexie`) as `in_progress`.
2. **Idempotent server submission:** On submit, the attempt moves to `pending_sync` in the `outbox` with a device-generated UUID `client_attempt_id`.
3. **Database-enforced deduplication:** `POST /api/v1/quiz-attempts` (and `/batch` up to 20 attempts) executes a single Postgres transaction (`submit_quiz_attempt`) with `INSERT ... ON CONFLICT (user_id, client_attempt_id) DO NOTHING`. Retries return `200` with `"duplicate": true` and the stored server score.
4. **Visible sync states:** Every attempt clearly displays *Saved on device*, *Syncing*, *Synced*, or *Needs attention*.

```mermaid
sequenceDiagram
    autonumber
    actor S as Student
    participant App as PassAm PWA
    participant DB as IndexedDB (Dexie)
    participant API as /api/v1/quiz-attempts
    participant PG as PostgreSQL

    Note over App,DB: While online: quiz pack saved locally
    S->>App: Start quiz (offline)
    App->>DB: Create attempt with client_attempt_id (in_progress)
    loop Every answer
        App->>DB: Autosave answer
    end
    S->>App: Submit
    App->>DB: status = pending_sync, enqueue in outbox
    App-->>S: Saved on device — will sync automatically
    Note over App: Connectivity returns (online / focus / Web Lock)
    App->>API: POST queued batch
    API->>PG: RPC submit_quiz_attempt (score & insert atomically)
    PG-->>API: Created (201) or Existing duplicate (200)
    API-->>App: Authoritative server score
    App->>DB: status = synced, update score, clear outbox
```

### Sync engine rules

- **Triggers:** App start, `online` event, `visibilitychange`, sign-in, Background Sync (where supported), and manual **Sync now**.
- **Probe connectivity:** Verify real reachability via `HEAD /api/v1/health` (don't trust `navigator.onLine` alone).
- **Single-flight locking:** Coordinate cross-tab sync using the **Web Locks API** (`navigator.locks`) with exponential backoff + jitter on `5xx`/network errors.

---

## AI orchestration & low-data principles

- **Unified interface (`src/lib/ai/provider.ts`):**
  - **Primary chat:** Groq (`llama-3.3-70b-versatile`) for ultra-low latency on 3G connections.
  - **Structured generation & fallback:** Google Gemini (`gemini-2.5-flash`) for Zod-validated exams/flashcards and automatic fallback if Groq times out or hits `429`/`5xx`.
  - **Voice:** Deepgram `nova-2` with compressed browser audio uploads.
  - **Web search:** Exa AI neural search with offline snippet saving.
- **Safety & cost control:** Server-only API keys, `ai_usage` daily quota counters per user, prompt-injection boundaries, and cached per-question explanations.
- **Low-data design:** Text-first Markdown notes, batched sync requests, Brotli/gzip compression, and persistent **Low-Data Mode** honoring browser `Save-Data` hints.

---

## Study plans, analytics, calendar & admin

- **Deterministic study planner (`src/lib/planner/`):** Combines exam dates, weekly study hours, free time slots, and analytics weak topics to generate balanced study blocks + spaced-repetition checkpoints. AI writes encouraging rationales without altering schedule math.
- **Analytics:** SQL views (`topic_performance`, `daily_activity`) powering overall accuracy, GPA tracking, study streaks, and weak-topic prioritization (merging synced server data with local pending-sync attempts).
- **Calendar:** RFC 5545 `.ics` export with stable `UID`s (updates cleanly on re-import), Google Calendar quick-add links, printable/PDF schedule view, and `Africa/Lagos` default timezone support.
- **Admin dashboard (`/admin`):** Role-guarded via `proxy.ts`, API checks, and `is_admin()` RLS; supports user management, curriculum editing, CSV bulk question import, AI quiz draft approval, usage reports, and `audit_logs`.

---

## Security and privacy

- **Row Level Security (RLS):** Default-deny policies on all Supabase tables; answer keys (`question_keys`) are hidden from students during timed/exam mode.
- **API authentication & validation:** Every `/api/*` route validates auth/session and parses payloads with Zod; client-submitted scores or user IDs are never trusted.
- **XSS & redirect safety:** Email template HTML is escaped and rendered inside `<iframe sandbox="" />`; OAuth/email callbacks validate relative `next` redirects.
- **Header-budget guard:** `src/proxy.ts` and `src/utils/cookies.ts` enforce strict cookie budgets (`< 10 KB`) with `/session-reset` recovery to avoid Vercel HTTP `431`/`494` header errors.
- **Privacy (NDPA 2023):** Minimal personal data collection suitable for both secondary and university learners.

---

## Delivery roadmap

This roadmap bridges the **current live codebase** to the **full unified platform**:

### Phase 0 & 1 — Working Foundation & Security Hardening ✅ *(Completed)*
- [x] Next.js 16 App Router, TypeScript, Tailwind CSS v4 glassmorphic UI, `src/proxy.ts` session guard
- [x] Supabase Auth + Demo Mode with cookie-size guard (`< 10 KB`) & `/session-reset`
- [x] Groq streaming Study Hub + plain-text attachments + Deepgram voice dictation
- [x] Gemini 2.5 Flash 3D Flashcards, Quizzes, Timed Tests, and Mixed Exams
- [x] Exa AI Resource Library with `localStorage` offline bookmarks
- [x] Dashboard with streak engine, `.ics` + Google Calendar export, email digest simulator, and real Profile cache/latency tools
- [x] API route authentication (`requireApiAuth`), email HTML escaping + iframe `sandbox`, and safe callback redirects

### Phase 2 — Unified Database, `/api/v1` & AI Gateway ✅ *(Completed)*
- [x] Set up Supabase migrations ([0001_phase2_core.sql](supabase/migrations/0001_phase2_core.sql)) and strict DB types (`src/types/database.ts`)
- [x] Add `profiles` table (supporting both **University** and **WAEC/NECO/JAMB** tracks), `subjects`, `topics`, `resources`, `quizzes`, `questions`, `question_keys`, `attempt_answers`, and `ai_usage`
- [x] Upgrade `quiz_attempts` with `client_attempt_id` + `UNIQUE (user_id, client_attempt_id)` and create `submit_quiz_attempt` Postgres RPC for server-authoritative scoring
- [x] Build unified `AIProvider` abstraction (`groq` primary + `gemini` fallback + daily `ai_usage` quotas)
- [x] Introduce versioned `/api/v1/*` Route Handlers with shared Zod schemas and standardized error envelopes

### Phase 3 — Offline-First Engine (Serwist + Dexie + Sync) ✅ *(Completed)*
- [x] Replace `next-pwa` + `localStorage` arrays with `@serwist/next` (`src/app/sw.ts`, `src/app/offline/page.tsx`) and `dexie` (`src/lib/offline/db.ts`)
- [x] Build offline pack downloader (`packs`, `resources`) for quizzes and Markdown study notes (`src/lib/offline/packs.ts`)
- [x] Build static offline-capable UI shells (`/quizzes`, `/take`, `/results`, `/library`) reading directly from IndexedDB
- [x] Implement `outbox` + sync engine (`Web Locks`, `HEAD /api/v1/health` probe, exponential backoff, *Saved on device / Syncing / Synced / Needs attention* badges)
- [x] Handle offline token expiry gracefully without losing queued attempts (`src/lib/offline/auth-cache.ts` + session refresh in `sync-engine.ts`)

### Phase 4 — Curriculum Seeding, Deterministic Planner & Analytics ✅ *(Completed)*
- [x] Create `supabase/seed.sql` with starter **University** courses and **WAEC/NECO/JAMB** subjects, topics, Markdown notes, and published quizzes
- [x] Add SQL analytics views (`topic_performance`, `daily_activity`) in `supabase/migrations/0002_phase4_planner_analytics.sql` and Recharts mastery & weak-topic dashboards (`/analytics`)
- [x] Implement deterministic study planner (`study_plans`, `study_sessions`, `src/lib/planner/scheduler.ts`, `/study-plan`) with auto-replanning, Google Calendar links, printable/PDF view, and RFC 5545 `.ics` export (`src/lib/calendar/ics.ts`)

### Phase 5 — Admin CMS & Content Moderation ✅ *(Completed)*
- [x] Build role-guarded `/admin` UI (`src/app/admin/`) + middleware & `is_admin()` RLS helper + `audit_logs` ([0003_phase5_admin_audit.sql](supabase/migrations/0003_phase5_admin_audit.sql))
- [x] Add user role/status management, subject/topic/resource CRUD, CSV question bank import (`src/lib/admin/csv.ts`), AI-draft review/publish/versioning workflow, and overview reports

### Phase 6 — Automated Testing, CI/CD & Showcase Polish ✅ *(Implemented)*
- [x] Add **Vitest** unit tests (`tests/unit/*`: deterministic planner, `.ics` generator, CSV parser, Dexie/outbox lifecycle) and `/api/v1` + SQL RLS/idempotency tests (`tests/integration/api-v1.test.ts`, `supabase/tests/rls_and_idempotency.sql`)
- [x] Add **Playwright** E2E tests (`tests/e2e/offline-quiz.spec.ts`, `tests/e2e/planner-and-nav.spec.ts`) covering `context.setOffline(true)` quiz persistence & submission
- [x] Configure `.github/workflows/ci.yml` (`typecheck`, `lint`, `test`, `build`, `test:e2e`) and add `LICENSE`, `docs/architecture.md`, and `docs/offline-sync.md`
- [ ] Run mobile Lighthouse and WCAG 2.1 AA audit against your deployed production URL; capture screenshots and offline-sync demo GIF into `docs/screenshots/`

---

## Getting started

### Prerequisites

- **Node.js** (LTS 20+) and **npm**
- A **Supabase** project (or Supabase CLI + Docker for local development)
- API keys for **Groq**, **Google Gemini**, **Exa AI**, and **Deepgram**

### Local setup

```bash
git clone <your-repo-url>
cd PassAm
npm install
```

Create `.env.local` in the project root:

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
# SUPABASE_SECRET_KEY=            # Required starting Phase 2 (server-only)

# AI, Speech & Search (server-only)
GROQ_API_KEY=
GOOGLE_GENERATION_API_KEY=        # Or GEMINI_API_KEY
EXA_API_KEY=
DEEPGRAM_API_KEY=
```

Apply the current database schema in your Supabase SQL Editor using [schema.sql](file:///c:/Users/Alabosi/Documents/Projects/PassAm/schema.sql), then start the app:

```bash
npm run dev      # http://localhost:3000
npm run lint     # ESLint checks
npm run build    # Production build (uses --webpack for PWA service worker)
npm run start    # Serve production build locally to test PWA behavior
```

---

## Testing & deployment

- **Current verification:** Run `npx tsc --noEmit`, `npm run lint`, and `npm run build` before committing changes.
- **Target verification (Phase 6):** `npm test` (Vitest unit & RLS integration tests) and `npm run test:e2e` (Playwright offline-sync verification) gated via GitHub Actions.
- **Deployment:** Hosted on **Vercel** (Next.js App Router) + **Supabase** (PostgreSQL + Auth + Storage), selecting regions closest to Nigerian users (`eu-west-1` / `eu-central-1` or `af-south-1` where available) to minimize latency.

---

## Contributing and license

1. Fork or branch from `main`.
2. Ensure TypeScript, ESLint, and build checks pass cleanly.
3. Open a pull request referencing the relevant roadmap phase.

Released under the **MIT License**.
