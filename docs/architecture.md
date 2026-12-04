# PassAm System Architecture

## Overview

PassAm combines an online multi-modal AI tutor (Groq, Gemini, Deepgram, Exa AI) with an offline-first Progressive Web App architecture powered by Serwist, Dexie (IndexedDB), and Supabase PostgreSQL.

## Layers

1. **Client PWA Shell (`src/app/*`, `src/app/sw.ts`)**
   - Built with Next.js 16 App Router, React 19, and Tailwind CSS v4.
   - Offline-critical screens (`/quizzes`, `/take`, `/results`, `/library`, `/study-plan`, `/analytics`, `/offline`) are static client shells cached by Serwist with `ignoreSearch: true` so query parameters like `?quiz=` and `?attempt=` resolve cleanly offline.
2. **On-Device Storage & Sync (`src/lib/offline/*`)**
   - Dexie (`passam_offline_v1`) stores `packs`, `resources`, `attempts`, `outbox`, and `meta`.
   - `sync-engine.ts` coordinates single-flight cross-tab sync via Web Locks (`navigator.locks`), probes connectivity via `HEAD /api/v1/health`, and submits queued attempts in batches of up to 20.
3. **API Gateway (`src/app/api/v1/*`, `src/lib/api/*`)**
   - Route handlers verify sessions (`requireStudentStrict`, `requireStudentOrDemo`, `requireAdminAuth`), validate inputs with shared Zod schemas (`src/lib/validation/schemas.ts`), apply sliding-window rate limits, and return standardized `{ error: { code, message, details } }` payloads.
4. **AI Orchestration (`src/lib/ai/*`)**
   - `streamTutorWithFallback` and `generateStructuredWithFallback` abstract Groq (`llama-3.3-70b-versatile`) and Google Gemini (`gemini-2.5-flash`) with automatic fallback and per-user daily quotas (`ai_usage` + `increment_ai_usage` RPC).
5. **Deterministic Planner & Analytics (`src/lib/planner/*`, `src/lib/calendar/*`)**
   - Ranks topics by weakness (`topic_performance` SQL view) and exam proximity, schedules blocks in `Africa/Lagos` (`WAT`), and exports RFC 5545 `.ics` files with stable `UID`s.
6. **PostgreSQL & RLS (`supabase/migrations/*`)**
   - Default-deny Row Level Security across all tables, exam-mode `question_keys` protection, atomic `submit_quiz_attempt` idempotency, and admin-only `audit_logs`.
