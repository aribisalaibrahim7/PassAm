<div align="center">

# PassAm

**Offline-first academic support & exam-prep platform designed for Nigerian university students and WAEC/NECO/JAMB candidates**

*Learn anywhere. Revise offline. Pass am.*

[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-black?logo=nextdotjs)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](tsconfig.json)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_RLS-3ecf8e?logo=supabase&logoColor=white)](supabase/migrations/0001_phase2_core.sql)
[![Offline](https://img.shields.io/badge/Offline-Serwist_%2B_Dexie-5a0fc8)](docs/offline-sync.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[**Source Code**](https://github.com/aribisalaibrahim7/PassAm) · [**Live Demo Setup**](#deployment--demo-access) · [**Full Documentation Index**](docs/README.md) · [**System Architecture**](docs/architecture.md) · [**Offline Sync Spec**](docs/offline-sync.md)

</div>

PassAm is an **offline-first Progressive Web App (PWA)** built around the connectivity and mobile-data realities of Nigerian students — spanning both **university courses** (`CSC 301`, `MTH 201`, GPA tracking) and **secondary-school exams (WAEC, NECO, JAMB)**.

Rather than being another online-only AI chatbot, PassAm pairs a **Serwist Service Worker + Dexie (IndexedDB)** offline engine with **idempotent server-authoritative scoring** in PostgreSQL, a **multi-provider AI tutor** (Groq + Gemini + Deepgram + Exa), a **deterministic weekly study planner** (`.ics` + printable exports), Recharts **mastery analytics**, and a role-guarded **Admin Content Studio**.

---

## Visual Showcase

### Offline Quiz & Sync Walkthrough

*Login → AI Study Tutor → Flashcards/Assessments → Download Offline Pack → Complete Quiz in Airplane Mode → Reconnect & Sync:*

![PassAm Offline Quiz & Sync Walkthrough](docs/screenshots/offline-sync.gif)

### Key Screens

| Student Dashboard | AI Study Assistant |
|---|---|
| ![Student Dashboard](docs/screenshots/dashboard.png) | ![AI Study Assistant](docs/screenshots/tutor.png) |
| **Offline Quiz Runner** | **Performance & Mastery Analytics** |
| ![Offline Quiz Runner](docs/screenshots/quiz.png) | ![Performance & Mastery Analytics](docs/screenshots/analytics.png) |

---

## Table of Contents

- [Project Status & Roadmap](#project-status--roadmap)
- [The Problem & Solution](#the-problem--solution)
- [Tech Stack & Architectural Trade-Offs](#tech-stack--architectural-trade-offs)
- [System Architecture](#system-architecture)
- [Offline-First & Idempotent Sync Engineering](#offline-first--idempotent-sync-engineering)
- [Database Schema & Security](#database-schema--security)
- [API Endpoints (`/api/v1/*`)](#api-endpoints-apiv1)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Verification & Engineering Claims](#verification--engineering-claims)
- [Deployment & Demo Access](#deployment--demo-access)
- [Contributing & Commit Guidelines](#contributing--commit-guidelines)

---

## Project Status & Roadmap

Features are categorized strictly by what currently exists in the codebase versus active/future work:

### Implemented

- **Auth, Roles & Demo Sandbox (`src/proxy.ts`, `src/app/login/`, `src/utils/supabase/`)**: Supabase Auth (`@supabase/ssr`) email/password sign-up/login, email confirmation & password reset flows, relative `next` redirect validation, cookie header-size guard (`< 10 KB` with `/session-reset`), and 1-tap **Demo Mode** (`passam_demo_session`).
- **Offline-First Engine (`src/app/sw.ts`, `src/lib/offline/*`, `/quizzes`, `/take`, `/results`, `/library`)**: Serwist PWA shell precaching with query-string support (`?quiz=`, `?attempt=`) while preserving Next.js `_rsc` routing, Dexie IndexedDB stores (`packs`, `resources`, `attempts`, `outbox`, `meta`), mid-quiz autosave surviving page reload and tab close/reopen, and a Web Locks + `HEAD /api/v1/health` exponential-backoff sync engine.
- **Database Migrations, RLS & Idempotent Scoring (`supabase/migrations/0001–0004`, `supabase/seed.sql`)**: Relational schema (`profiles`, `subjects`, `topics`, `resources`, `quizzes`, `questions`, `question_keys`, `quiz_attempts`, `attempt_answers`, `study_plans`, `study_sessions`, `ai_usage`, `audit_logs`), SQL views (`topic_performance`, `daily_activity`), exam-mode `question_keys` hiding via RLS, and the `submit_quiz_attempt` Postgres RPC.
- **Versioned API & Multi-Provider AI Gateway (`src/app/api/v1/*`, `src/lib/ai/provider.ts`)**: Zod-validated `/api/v1/*` handlers with standardized error envelopes, sliding-window rate limits, Groq (`llama-3.3-70b-versatile`) streaming chat with automatic Gemini (`gemini-2.5-flash`) fallback, atomic daily `ai_usage` quotas (`increment_ai_usage`), Deepgram `nova-2` voice dictation, and Exa AI academic search.
- **Deterministic Study Planner & Analytics (`src/lib/planner/`, `src/lib/calendar/ics.ts`, `/study-plan`, `/analytics`)**: Deterministic scheduler ranking topics from mastery accuracy + exam proximity in `Africa/Lagos` (`WAT`), RFC 5545 `.ics` calendar export with stable `UID`s, Google Calendar links, printable plan view, and Recharts accuracy/trend dashboards (with local offline fallback).
- **Admin Content Studio (`/admin`, `src/lib/admin/`)**: Role-guarded admin portal (`proxy.ts` + API auth + `is_admin()` RLS + `audit_logs`) for user role management, curriculum CRUD, CSV bulk question import, AI draft publishing/versioning, and overview reports.
- **Automated Testing & CI (`tests/unit/*`, `tests/integration/*`, `tests/e2e/*`, `.github/workflows/ci.yml`)**: Vitest unit & `/api/v1` contract suites (`18/18` passing), Playwright E2E offline & UI suites (`7/7` passing), TypeScript/ESLint/production build verification, and SQL RLS/idempotency test script (`supabase/tests/rls_and_idempotency.sql`).

### In Progress

- **Hosted Production Deployment & Demo URL**: Publishing the live Vercel + Supabase demo environment with a read-safe seeded demo account and adding the live link to the header above.
- **Production Audits**: Running mobile Lighthouse performance/PWA checks and a WCAG 2.1 AA accessibility audit against the live deployment.

### Planned

- **Expanded Curriculum Packs**: Pre-built full-syllabus WAEC, NECO, JAMB, and multi-university past-question bundles beyond the starter seed (`supabase/seed.sql`).
- **Collaborative Cohort Features**: Teacher/study-group pack sharing and class leaderboards.
- **Native Mobile Wrapper**: Capacitor/TWA packaging for Google Play distribution.

---

## The Problem & Solution

| Obstacle | Effect on Nigerian Students | How PassAm Solves It |
|---|---|---|
| **Expensive Mobile Data** | Long streaming sessions burn prepaid bundles quickly. | Text-first streaming AI, compressed voice uploads, low-data toggles, and download-once study packs. |
| **Unreliable Connectivity** | Dropped 3G/4G connections lose quiz progress or duplicate submissions. | IndexedDB autosave on every answer, Serwist offline shell routing, Web Locks sync, and UUID idempotency. |
| **Scattered Materials** | Past questions and notes live across WhatsApp PDFs and paywalls. | Curated University + WAEC/NECO/JAMB syllabus packs paired with Exa AI neural academic search. |
| **Passive Revision** | Re-reading PDFs hides weak syllabus topics until exam day. | Active-recall 3D flashcards, objective/timed exams, topic accuracy analytics, and weak-topic study plans. |

---

## Tech Stack & Architectural Trade-Offs

| Layer | Technology | Trade-Off & Rationale |
|---|---|---|
| **Framework & UI** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Recharts, KaTeX | Single typed codebase. SSR pages alone fail offline, so offline-critical screens (`/quizzes`, `/take`, `/results`, `/library`, `/analytics`) use static client shells reading IndexedDB. |
| **Backend & Validation** | Next.js Route Handlers (`/api/v1/*`), Zod | Co-located with UI with zero extra server to deploy; heavy scoring and analytics run inside PostgreSQL RPCs and views. |
| **Database & Auth** | Supabase PostgreSQL (RLS + Views + RPCs), `@supabase/ssr` | JWT authentication integrates directly with Row Level Security; offline auth identity is cached locally (`auth-cache.ts`) and refreshed at sync time. |
| **Offline & PWA** | Serwist (`@serwist/next`, `sw.ts`) + Dexie (IndexedDB) | Structured indexed storage for packs/attempts/outbox far beyond `localStorage` limits; uses `next build --webpack` because Serwist hooks into webpack compilation. |
| **AI, Voice & Search** | Groq (`llama-3.3-70b-versatile`), Gemini (`gemini-2.5-flash`), Deepgram (`nova-2`), Exa AI | Low-latency chat (Groq), reliable structured JSON & fallback (Gemini), compressed speech-to-text (Deepgram), and academic web search (Exa), all behind server-only keys. |
| **Testing & CI** | Vitest, `fake-indexeddb`, Playwright Chromium, GitHub Actions | Automated unit, route-contract, and real offline browser (`context.setOffline(true)`) verification on every push/PR. |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Device["Student Device (Installed PWA)"]
        UI["Next.js 16 Client Shells<br/>React 19 · Tailwind v4 · Recharts"]
        SW["Service Worker (Serwist)<br/>Precached shells & static chunks"]
        IDB[("IndexedDB (Dexie)<br/>packs · resources · attempts · outbox")]
        SYNC["Sync Engine<br/>Web Locks + backoff"]
        UI <--> IDB
        UI <--> SW
        SYNC <--> IDB
    end

    subgraph Edge["Next.js Server / Vercel"]
        PROXY["src/proxy.ts<br/>Auth & cookie-budget guard"]
        API["/api/v1/* Route Handlers<br/>Zod validation + rate limits"]
    end

    subgraph Supabase["Supabase"]
        AUTH["Auth (JWT)"]
        PG[("PostgreSQL<br/>RLS + submit_quiz_attempt + Views")]
    end

    subgraph Providers["Server-Side AI & Search"]
        GROQ["Groq (Llama 3.3)"]
        GEMINI["Gemini 2.5 Flash"]
        DG["Deepgram (Nova-2)"]
        EXA["Exa AI"]
    end

    UI -->|"online API calls"| API
    SYNC -->|"batch sync (<=20)"| API
    PROXY --> API
    API --> AUTH
    API --> PG
    API --> GROQ
    API --> GEMINI
    API --> DG
    API --> EXA
```

---

## Offline-First & Idempotent Sync Engineering

**Guarantee:** A student can download a study/quiz pack, enable airplane mode, answer questions, refresh or close/reopen the browser tab without losing progress, submit offline, and synchronize the attempt **exactly once** on reconnect.

1. **Zero-loss local writes (`src/lib/offline/attempts.ts`)**: Starting a quiz creates an `in_progress` attempt in Dexie keyed by a device-generated UUID `clientAttemptId`. Every option click or theory edit saves immediately to IndexedDB.
2. **Atomic outbox queueing**: Submitting writes the completed attempt (`status = pending_sync` for server-backed quizzes, or `synced` for local/demo packs) and inserts the outbox payload inside a single Dexie `rw` transaction (`attempts` + `outbox`).
3. **Database-enforced idempotency (`supabase/migrations/0001_phase2_core.sql`)**:
   - `quiz_attempts` enforces `UNIQUE (user_id, client_attempt_id)`.
   - `submit_quiz_attempt` verifies quiz access, grades answers server-side against `question_keys`, and executes `INSERT INTO public.quiz_attempts (...) ON CONFLICT (user_id, client_attempt_id) DO NOTHING RETURNING id INTO v_attempt_id`.
   - Because `INSERT ... ON CONFLICT DO NOTHING` returns no row on duplicate conflict, the RPC performs both a pre-insert lookup and a post-conflict fallback (`IF v_attempt_id IS NULL THEN SELECT id, score, COALESCE(total_questions, total), percentage, grade INTO v_existing FROM public.quiz_attempts WHERE user_id = v_user_id AND client_attempt_id = p_client_attempt_id ...`), returning HTTP `200` with `duplicate: true` and the original stored score—never creating duplicate rows or overwriting previous results.
4. **Cross-tab & flaky-network sync (`src/lib/offline/sync-engine.ts`)**:
   - Coordinates across browser tabs with `navigator.locks` (`passam_sync_lock`).
   - Probes real server reachability via `HEAD /api/v1/health` (not `navigator.onLine` alone).
   - Handles `401` token expiration with a single `refreshSession()` retry before pausing safely (`needsReauth`) without dropping queued attempts, and retries `429`/`5xx` via exponential backoff + jitter (`outbox.ts`).

```mermaid
sequenceDiagram
    autonumber
    actor S as Student
    participant App as PassAm PWA
    participant DB as IndexedDB (Dexie)
    participant API as /api/v1/quiz-attempts/batch
    participant PG as PostgreSQL (submit_quiz_attempt)

    S->>App: Open /take?quiz=<id> (Offline)
    App->>DB: Create/resume attempt (in_progress, client_attempt_id)
    S->>App: Select answers + reload / reopen tab
    App->>DB: Restore saved answers seamlessly
    S->>App: Submit Quiz (Offline)
    App->>DB: Transaction: status=pending_sync + enqueue outbox
    Note over App: Connectivity returns (online / focus / Web Lock)
    App->>API: POST batch (with client_attempt_id)
    API->>PG: submit_quiz_attempt RPC
    PG->>PG: INSERT ... ON CONFLICT DO NOTHING RETURNING id
    alt Duplicate retry (v_attempt_id IS NULL)
        PG->>PG: SELECT existing attempt score & grade
        PG-->>API: 200 OK { duplicate: true, score, percentage, grade }
    else First submission
        PG-->>API: 201 Created { duplicate: false, score, percentage, grade }
    end
    API-->>App: Authoritative result
    App->>DB: status=synced + clear outbox
```

---

## Database Schema & Security

Migrations in `supabase/migrations/` define 15 tables, SQL analytics views, and security-definer RPCs:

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

- **Default-Deny RLS**: Every user table restricts `SELECT`/`INSERT`/`UPDATE`/`DELETE` to `auth.uid() = user_id` or `public.is_admin()`.
- **Exam Key Protection**: `question_keys` RLS blocks students from selecting answer keys whenever `quizzes.mode = 'exam'`, and `/api/v1/quizzes/[id]` withholds keys in exam mode (`tests/integration/api-v1.test.ts`).
- **Role-Guarded Admin**: `/admin` is protected across three independent layers (`src/proxy.ts`, `requireAdminAuth()` in `/api/v1/admin/*`, and `public.is_admin()` in RLS), with actions recorded in `audit_logs`.
- **XSS, Redirect & Cookie-Budget Safety**: Email digest HTML is escaped and rendered in `<iframe sandbox="" />`; OAuth/email callbacks validate relative `next` paths; `src/proxy.ts` enforces `< 10 KB` cookie budgets with `/session-reset` recovery to avoid Vercel HTTP `431`/`494` header errors.

---

## API Endpoints (`/api/v1/*`)

| Domain | Endpoints | Auth Guard |
|---|---|---|
| **Auth & Profile** | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/session`, `GET/PATCH /me` | Supabase Auth (`requireStudentStrict`) |
| **Curriculum & Resources** | `GET /subjects`, `GET /subjects/:id/topics`, `GET /resources`, `GET /resources/:id` | Public read (`published`) / Auth |
| **Quizzes & Packs** | `GET/POST /quizzes`, `GET /quizzes/:id`, `GET /quizzes/:id/offline-pack`, `POST /quizzes/generate`, `POST /quizzes/:id/publish` | `requireStudentOrDemo` / `requireStudentStrict` |
| **Idempotent Attempts** | `GET/POST /quiz-attempts`, `POST /quiz-attempts/batch` | `requireStudentStrict` |
| **AI Tutor & Legacy Proxies** | `POST /ai/tutor`, `GET/POST /ai/tutor/conversations`, `GET/PATCH/DELETE /ai/tutor/conversations/:id`, plus `/api/chat`, `/api/generate-exam`, `/api/generate-flashcards`, `/api/search`, `/api/transcribe` | `requireStudentOrDemo` + daily `ai_usage` quota |
| **Planner & Analytics** | `GET/POST /study-plans`, `GET/PATCH/DELETE /study-plans/:id`, `PATCH /study-plans/:id/sessions/:sessionId`, `GET /study-plans/:id/export`, `GET /analytics/summary`, `GET /analytics/topics` | `requireStudentStrict` |
| **Admin & System** | `GET /admin/users`, `PATCH /admin/users/:id`, `POST /admin/subjects`, `POST/PATCH/DELETE /admin/resources`, `GET/POST /admin/quizzes`, `GET /admin/reports/overview`, `GET/HEAD /health` | `requireAdminAuth` (except `/health`) |

---

## Project Structure

```text
PassAm/
├── .github/workflows/ci.yml        # Automated CI: typecheck, lint, Vitest, build, Playwright E2E
├── docs/
│   ├── screenshots/                # Live app screenshots & offline-sync.gif walkthrough
│   ├── README.md                   # Complete documentation hub (Product, Engineering, Legal, GTM)
│   ├── product-vision.md           # Mission & product principles
│   ├── prd.md                      # Functional & non-functional requirements
│   ├── business-model-canvas.md    # Segments, pricing & unit economics
│   ├── user-personas.md            # University, WAEC/JAMB & admin personas
│   ├── ux-ui-specifications.md     # Design tokens, flows & accessibility
│   ├── architecture.md             # Layer-by-layer system architecture & ADRs
│   ├── technical-specifications.md # Dependencies, Serwist, Dexie & CI specs
│   ├── database-schema.md          # PostgreSQL ERD, tables, RLS & RPCs
│   ├── api-documentation.md        # /api/v1/* & /api/* endpoints & error contracts
│   ├── offline-sync.md             # Zero-data-loss & idempotency guarantees
│   ├── security-plan.md            # Threat model, RLS, key isolation & audit log
│   ├── privacy-policy.md           # NDPA 2023-aligned privacy policy
│   ├── terms-of-service.md         # Platform usage, exam integrity & MIT terms
│   ├── mvp-roadmap.md              # Implemented vs In Progress vs Planned milestones
│   └── go-to-market-strategy.md    # Nigerian campus & exam-center GTM strategy
├── src/
│   ├── app/                        # Next.js 16 App Router pages, sw.ts, and /api/* handlers
│   ├── components/                 # Navigation, ContentWrapper, OfflineSyncProvider, AIResponseContent
│   ├── lib/
│   │   ├── admin/                  # Audit logger & CSV bulk question importer
│   │   ├── ai/                     # Unified Groq/Gemini provider + prompt guardrails
│   │   ├── api/                    # Auth guards, error envelopes, rate limiting
│   │   ├── calendar/               # RFC 5545 .ics export generator
│   │   ├── offline/                # Dexie DB, packs, attempts, outbox, Web Locks sync engine
│   │   ├── planner/                # Deterministic scheduler & weak-topic ranking
│   │   └── validation/             # Shared Zod request/response schemas
│   ├── types/database.ts           # Strict PostgreSQL & view types
│   ├── utils/                      # Supabase SSR helpers, cookie guards, streak, demo storage
│   └── proxy.ts                    # Next.js 16 session refresh, admin guard & header guard
├── supabase/
│   ├── migrations/                 # 0001_phase2_core.sql .. 0004_student_learning_tracks.sql
│   ├── seed.sql                    # Starter University + WAEC/NECO/JAMB curriculum & quizzes
│   └── tests/rls_and_idempotency.sql # SQL verification script for RLS & duplicate attempt RPC
├── tests/
│   ├── unit/                       # Vitest + fake-indexeddb unit tests
│   ├── integration/                # /api/v1 route handler contract tests
│   └── e2e/                        # Playwright Chromium E2E & offline tests
├── .env.example
├── LICENSE
└── package.json
```

---

## Getting Started

### Prerequisites

- **Node.js** 20+ and **npm**
- A **Supabase** project (or local Supabase CLI + Docker)
- Server-side API keys for **Groq**, **Google Gemini**, **Exa AI**, and **Deepgram** (optional if exploring Demo Mode)

### Local Setup

```bash
git clone https://github.com/aribisalaibrahim7/PassAm.git
cd PassAm
npm install
cp .env.example .env.local
```

Populate `.env.local` (never commit `.env*` files with real credentials — see [.env.example](.env.example)):

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SECRET_KEY=              # Server-only (admin routes)

AI_PRIMARY_PROVIDER=groq
GROQ_API_KEY=
GEMINI_API_KEY=
EXA_API_KEY=
DEEPGRAM_API_KEY=
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Apply the SQL migrations (`supabase/migrations/0001_phase2_core.sql` through `0004_student_learning_tracks.sql`) and starter curriculum (`supabase/seed.sql`) via the Supabase SQL Editor or `supabase db reset`, then start PassAm:

```bash
npm run dev      # Development server on http://localhost:3000
npm run build    # Production build with Serwist Service Worker (--webpack)
npm run start    # Serve production build locally to test PWA & offline behavior
```

---

## Verification & Engineering Claims

| Check | Command | What It Verifies | Status |
|---|---|---|---|
| **Type Safety** | `npm run typecheck` | Strict `tsc --noEmit` across `src/` and `tests/` | Automated in CI & verified locally |
| **Linting** | `npm run lint` | Next.js Core Web Vitals + TypeScript ESLint rules | Automated in CI & verified locally |
| **Unit & API Contracts** | `npm test` | Deterministic scheduler, `.ics` UID stability, CSV parser, Dexie/outbox lifecycle (`fake-indexeddb`), AI markdown guardrails, `/api/v1` auth/Zod/201-vs-200 duplicate-score contracts (`18/18` tests) | Automated in CI & verified locally |
| **Production PWA Build** | `npm run build` | Webpack production bundle (`next build --webpack`) + Serwist `/sw.js` precaching | Automated in CI & verified locally |
| **Offline & UI E2E** | `npm run test:e2e` | Playwright Chromium (`7/7` specs): Demo login, offline `/quizzes` → `/take` navigation, mid-quiz reload + tab close/reopen persistence, offline `/results` grading, study planner + analytics charts, auth recovery, and streamed Markdown/KaTeX UI | Automated in CI & verified locally |
| **Postgres RLS & Duplicate RPC** | `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_idempotency.sql` | Exam-mode `question_keys` hiding, student-to-student RLS isolation, and `submit_quiz_attempt` duplicate retry returning original stored `attempt_id`, `score`, and `percentage` even with altered retry answers | SQL test script provided (run against live Supabase/Postgres) |

---

## Deployment & Demo Access

PassAm is configured for **Vercel** (Next.js App Router) + **Supabase** (PostgreSQL + Auth), selecting regions closest to Nigerian users (`eu-west-1` / `eu-central-1` or `af-south-1` where supported) for lower mobile round-trip latency.

1. Connect the repository in Vercel and add the server environment variables from `.env.example`.
2. Push migrations (`supabase/migrations/*`) and `supabase/seed.sql` to your production Supabase project.
3. For recruiter walkthroughs without exposing real student records, visitors can click **Instant One-Tap Demo Login** on `/login` (`passam_demo_session`, backed strictly by browser `localStorage` and IndexedDB).

---

## Contributing & Commit Guidelines

1. Fork or branch from `main`.
2. Follow **Conventional Commits** for clear engineering history:
   - `feat: implement offline quiz synchronization`
   - `fix: prevent duplicate quiz attempt overwrites on retry`
   - `test: verify offline quiz survival across tab reopen`
   - `docs: reconcile README status and offline sync spec`
3. Ensure `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and `npm run test:e2e` pass before opening a pull request.

Released under the **MIT License** — see [LICENSE](LICENSE).
