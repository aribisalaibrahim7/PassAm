# PassAm — Technical Specifications

## 1. Runtime, Tooling & Package Baseline (`package.json`)

| Component | Version / Configuration | Notes |
|---|---|---|
| **Node.js** | `>= 20` (tested on `v24.15.0`; CI pins Node `"20"`) | `dev`, `build`, `start` pass `--max-http-header-size=65536` |
| **Next.js** | `^16.5.0` (App Router, Webpack for Serwist PWA) | Uses `next build --webpack` (`src/proxy.ts` middleware convention) |
| **React** | `19.2.4` (`react`, `react-dom`) | Strict TypeScript (`tsc --noEmit`) |
| **Tailwind CSS** | `^4` (`@tailwindcss/postcss`) | Dark-first CSS variables + custom `.glass` styles |
| **Serwist** | `@serwist/next@^9.6.0`, `serwist@^9.6.0` | Generates `public/sw.js` from `src/app/sw.ts` (disabled in `development`) |
| **IndexedDB** | `dexie@^4.4.7` | Database `passam_offline_v1` |
| **Validation** | `zod@^4.6.7` | Shared request schemas in `src/lib/validation/schemas.ts` |
| **Database & Auth** | `@supabase/supabase-js@^2.105.4`, `@supabase/ssr@^0.10.3` | PostgreSQL + JWT cookies |
| **AI & Search SDKs** | `ai@^6.0.184`, `@ai-sdk/groq@^3.0.39`, `@ai-sdk/google@^3.0.75`, `@deepgram/sdk@^5.2.0`, `exa-js@^2.13.0` | Server-only API keys |
| **Charts & Math UI** | `recharts@^3.11.3`, `react-markdown@^10.1.0`, `remark-gfm@^4.0.1`, `remark-math@^6.0.0`, `rehype-katex@^7.0.1`, `katex@^0.19.1` | KaTeX `trust: false` |
| **Testing** | `vitest@^3.2.7`, `fake-indexeddb@^6.2.9`, `@playwright/test@^1.65.2` | Unit, route integration, and Chromium offline E2E |

---

## 2. Build, HTTP Headers & Cookie Budgets (`next.config.ts`, `src/proxy.ts`)

### Build & Service Worker Config
- `npm run build` compiles with Webpack (`next build --webpack`) so `@serwist/next` compiles `src/app/sw.ts` into `public/sw.js` (`register: true`, `reloadOnOnline: false`, `disable: NODE_ENV === "development"`).
- Precached app shells: `/offline`, `/quizzes`, `/take`, `/results`, `/library`, `/study-plan`, `/analytics`.
- Runtime caching rules in `src/app/sw.ts`:
  - `/api/*` (`GET`): `NetworkOnly` (never serves stale auth/API data).
  - Navigation requests matching `OFFLINE_SHELL_PATHS`: `NetworkFirst` (`cacheName: "pages-shell"`, `networkTimeoutSeconds: 4`, `ignoreSearch: true`, max `32` entries / 30 days) with `handlerDidError` fallback to `serwist.matchPrecache(pathname)` then `/offline`.
  - `/_next/static/*`: `CacheFirst` (`next-static`, 128 entries / 365 days).
  - Static fonts/images/styles: `StaleWhileRevalidate` (`static-assets`, 64 entries / 30 days).

### HTTP Security & Header Guardrails
- Global headers: `X-Content-Type-Options: nosniff`, `X-PassAm-Cookie-Policy: max-single=3800B; max-total=14000B; limit=Vercel-16KB`.
- `/api/(.*)` sets `Cache-Control: no-store, max-age=0`.
- `/session-reset` sets `Cache-Control: no-store, no-cache, must-revalidate`.
- `src/proxy.ts` (`PURGE_THRESHOLD_BYTES = 10_000`) clears oversized non-critical cookies while preserving `passam_demo_session` and redirecting to `/login`.

---

## 3. Client IndexedDB Store Specification (`src/lib/offline/db.ts`)

Database name: **`passam_offline_v1`** (Dexie schema v1)

| Object Store | Primary Key | Indexed Fields | Purpose |
|---|---|---|---|
| `packs` | `quizId` | `subjectId`, `version`, `downloadedAt` | Downloaded or locally generated quiz packs & questions |
| `resources` | `id` | `subjectId`, `topicId`, `downloadedAt` | Saved offline Markdown notes & bookmarks |
| `attempts` | `clientAttemptId` | `userId`, `quizId`, `status`, `updatedAt` | In-progress answers, provisional/server scores, sync states |
| `outbox` | `clientAttemptId` | `userId`, `nextRetryAt` | Retry queue with exponential backoff (`retryCount`, `lastError`) |
| `meta` | `key` | — | Cached offline user identity (`CachedUserIdentity`) and `last_synced_at` |

---

## 4. AI Orchestration, Quotas & Rate Limiting

- **Chat streaming (`streamTutorWithFallback`)**: Primary provider defaults to Groq (`GROQ_MODEL || "llama-3.3-70b-versatile"`), fallback to Gemini (`GEMINI_MODEL || "gemini-2.5-flash"`), customizable via `AI_PRIMARY_PROVIDER`.
- **Structured generation (`generateStructuredWithFallback`)**: Primary Gemini (strong Zod schema adherence via `generateObject`) with Groq fallback.
- **Per-user daily quota**: Enforced atomically in PostgreSQL via `increment_ai_usage(p_daily_limit, p_tokens)` (`AI_DAILY_LIMIT_PER_USER`, default `30`). Returns `429 QUOTA_EXCEEDED` when exhausted.
- **Sliding-window rate limiter (`src/lib/api/rate-limit.ts`)**: Per-user (or per `x-forwarded-for` IP) sliding window in-memory guard returning `429 RATE_LIMITED` + `Retry-After` header.
- **Payload limits (`src/lib/validation/schemas.ts`)**:
  - Tutor message: max `24,000` chars; max `40` messages/request.
  - Quiz generation: `3`–`60` questions (`topic` 2–200 chars).
  - Offline batch sync: `1`–`20` attempts per request, max `200` answers per attempt.
  - CSV bulk import: `csv_text` max `200,000` chars (`1`–`100` questions per quiz).

---

## 5. Verification & CI Specification (`.github/workflows/ci.yml`)

Every push/PR to `main` runs on `ubuntu-latest` (Node 20):
1. `npm run typecheck` (`tsc --noEmit`)
2. `npm run lint` (`eslint`)
3. `npm test` (`vitest run`)
4. `npm run build` (`next build --webpack` with placeholder Supabase env vars when secrets omitted)
5. `npx playwright install --with-deps chromium` + `npm run test:e2e` (runs against `npm run start -- --port 3001`, probing `/api/v1/health`)
