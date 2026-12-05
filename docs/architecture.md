# PassAm — Software Architecture

## 1. Architectural Style & System Context

PassAm is a **modular monolith + offline-first Progressive Web App (PWA)** built with Next.js 16 (App Router), backed by Supabase (PostgreSQL + Auth + RLS) and serverless Route Handlers deployed on Vercel.

```mermaid
flowchart LR
    subgraph Client["Student Browser / Installed PWA"]
        UI["Next.js 16 Client UI<br/>React 19 · Tailwind v4 · Recharts"]
        SW["Serwist Service Worker<br/>Precache + Runtime Cache (sw.ts)"]
        DEXIE[("Dexie IndexedDB<br/>passam_offline_v1")]
        SYNC["Sync Engine<br/>Web Locks + Health Probe + Backoff"]
        UI <--> DEXIE
        UI <--> SW
        SYNC <--> DEXIE
    end

    subgraph NextServer["Next.js Server / Vercel"]
        PROXY["src/proxy.ts<br/>Cookie Budget + Auth + /admin Guard"]
        API["/api/v1/* & /api/* Route Handlers<br/>Zod Schemas + Rate Limits + AI Gateway"]
    end

    subgraph Supabase["Supabase Platform"]
        AUTH["Supabase Auth (JWT)"]
        PG[("PostgreSQL 15+<br/>RLS · submit_quiz_attempt · Views")]
    end

    subgraph ExternalAI["Server-Side AI & Search"]
        GROQ["Groq (llama-3.3-70b-versatile)"]
        GEMINI["Google Gemini (gemini-2.5-flash)"]
        DG["Deepgram (nova-2 STT)"]
        EXA["Exa AI Neural Search"]
    end

    UI -->|"Online fetch / SSE stream"| PROXY
    SYNC -->|"POST /api/v1/quiz-attempts/batch"| PROXY
    PROXY --> API
    API --> AUTH
    API --> PG
    API --> GROQ
    API --> GEMINI
    API --> DG
    API --> EXA
```

---

## 2. Layer Responsibilities

### Layer 1: Edge Proxy (`src/proxy.ts` & `src/utils/supabase/middleware.ts`)
- Runs on matched non-static routes (explicitly excluding `/_next/static`, `/_next/image`, `favicon.ico`, `/session-reset`, and image assets).
- Enforces the **10 KB cookie header guard** (`PURGE_THRESHOLD_BYTES = 10_000`) to prevent Vercel HTTP `431`/`494` failures by clearing bloated non-critical cookies while preserving `passam_demo_session`.
- Refreshes Supabase SSR session cookies and enforces route protection for `/dashboard`, `/study`, `/assessments`, `/resources`, `/profile`, and strict `role === 'admin'` checks on `/admin`.

### Layer 2: Offline-First PWA & Client Shells (`src/app/sw.ts`, `src/lib/offline/*`)
- **Serwist (`src/app/sw.ts`)**:
  - Precaches static app shells (`/offline`, `/quizzes`, `/take`, `/results`, `/library`, `/study-plan`, `/analytics`) and build chunks (`additionalPrecacheEntries`).
  - Uses `urlManipulation` to match query-parameterized URLs (such as `/take?quiz=<id>` and `/results?attempt=<id>`) cleanly while ignoring Next.js `_rsc` requests so client router payloads are never corrupted with HTML.
  - Disables `navigationPreload` and `reloadOnOnline` (`next.config.ts`) so offline navigations and reconnect sync transitions never abort or wipe in-flight client state.
  - Registers background sync (`passam-attempt-sync`) posting `PASSAM_TRIGGER_SYNC` messages to active window clients.
- **Dexie (`src/lib/offline/db.ts`)**: Local `passam_offline_v1` IndexedDB database with 5 object stores (`packs`, `resources`, `attempts`, `outbox`, `meta`).
- **Sync Engine (`src/lib/offline/sync-engine.ts`)**: Acquires a single-flight `navigator.locks` lock (`passam_sync_lock`), probes `HEAD /api/v1/health`, handles `401` token refresh once, and submits batches up to 20 attempts via `POST /api/v1/quiz-attempts/batch`.

### Layer 3: API Gateway (`src/app/api/v1/*`, `src/lib/api/*`, `src/lib/validation/schemas.ts`)
- Standardized auth helpers: `requireStudentStrict()`, `requireStudentOrDemo()`, and `requireAdminAuth()`.
- Standardized error payloads (`{ error: { code, message, details } }`) via `apiError()` / `handleZodError()` and sliding-window rate limits (`checkRateLimit()`).

### Layer 4: Domain Modules (`src/lib/*`)
- **AI Orchestration (`src/lib/ai/provider.ts`, `guardrails.ts`)**: Automatic provider fallback (`streamTutorWithFallback`, `generateStructuredWithFallback`) paired with `increment_ai_usage` daily quotas and prompt boundaries.
- **Deterministic Study Planner (`src/lib/planner/scheduler.ts`, `topic-signals.ts`)**: Pure TypeScript scheduling ranked by `accuracy_pct` weakness and exam countdowns, outputting blocks in `Africa/Lagos` (`WAT`) and RFC 5545 `.ics` files (`src/lib/calendar/ics.ts`).
- **Admin Utilities (`src/lib/admin/csv.ts`, `audit.ts`)**: CSV quiz bank parser and structured `audit_logs` writer.

### Layer 5: PostgreSQL, RLS & RPCs (`supabase/migrations/*`)
- Default-deny RLS across all tables; answer key isolation for `exam` mode quizzes.
- Atomic scoring and idempotency inside `submit_quiz_attempt` and quota enforcement inside `increment_ai_usage`.

---

## 3. Key Architectural Decisions (ADRs)

| Decision | Chosen Approach | Rationale |
|---|---|---|
| **Offline storage engine** | Dexie (IndexedDB) + Serwist | `localStorage` is synchronous, tiny (~5 MB), and unindexed; Serwist replaces deprecated `next-pwa` with active Next.js 16 support (using `--webpack` build). |
| **Attempt deduplication** | Device UUID `client_attempt_id` + `ON CONFLICT DO NOTHING` + `SELECT` fallback | Retries across dropped connections or multiple tabs must return the original authoritative score without errors or duplicate rows. |
| **Exam answer protection** | Split `questions` and `question_keys` tables with RLS | Allows students to download exam questions offline while withholding answer keys until server grading. |
| **Study schedule generation** | Deterministic TS scheduler + optional AI rationale | Prevents LLM arithmetic/date hallucinations and works identically offline and in unit tests. |
| **AI resilience** | Single `AIProvider` wrapping Groq & Gemini | Balances Groq's fast streaming UX with Gemini's reliable structured JSON schemas and mutual fallback. |
