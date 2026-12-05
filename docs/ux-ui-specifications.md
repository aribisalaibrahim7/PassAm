# PassAm — UX / UI Specifications

## 1. Design Language & Theme Tokens (`src/app/globals.css`)

PassAm defaults to a high-contrast dark glassmorphic interface (`<html class="h-full antialiased dark">`) paired with light-mode variables for accessibility and print clarity.

| Token | Light Mode | Dark Mode (Default) | Usage |
|---|---|---|---|
| `--background` | `#f8fafc` | `#060608` | Root canvas |
| `--foreground` | `#0f172a` | `#f8fafc` | Primary typography |
| `--primary` | `#4f46e5` | `#6366f1` | Primary CTAs, active nav states, charts |
| `--accent` | `#0ea5e9` | `#22d3ee` | Secondary accents, daily trend chart stroke |
| `--card` | `rgba(255, 255, 255, 0.7)` | `rgba(24, 24, 27, 0.6)` | Translucent card surfaces |
| `--border` | `rgba(226, 232, 240, 0.8)` | `rgba(39, 39, 42, 0.5)` | Hairline borders |
| `--font-sans` | `"Inter", system-ui, -apple-system, ...` | Same | Body & UI typography |

### Signature Visual Utilities
- `.glass`: `backdrop-filter: blur(20px) saturate(190%–200%)` translucent surfaces with subtle inner edge contrast.
- `.aurora-bg` / `.aurora-blob`: Ambient non-blocking background depth behind `main` (`z-index: 10`).
- `.glow-primary` / `.glow-accent`: Subtle `20px` halo used sparingly on active badges and hero icons.

---

## 2. Shell & Responsive Navigation (`src/components/navigation.tsx`, `src/components/content-wrapper.tsx`)

### Navigation Architecture
- **Desktop (`md` and above)**: Collapsible fixed left sidebar (`w-64` expanded, `w-20` collapsed persisted in `localStorage` key `passam_sidebar_collapsed`), showing:
  - Primary items: **Dashboard**, **Study Hub**, **Assessments**, **Offline Quizzes**, **Study Plan**, **Analytics**, **Saved Notes**, **Search**, **Profile**, plus conditional **Admin Studio** when `session.role === "admin"`.
  - User summary card (`Demo` / student identity) and live **Connection** indicator (`Online` / `Offline` via `useSyncExternalStore` on `navigator.onLine`).
- **Mobile (`< md`)**: Fixed bottom navigation bar exposing the 5 core routes (`Dashboard`, `Study Hub`, `Assessments`, `Search`, `Profile`) plus mobile drawer access to offline/planner routes, while `ContentWrapper` applies `pt-16 md:pt-0` and `pb-16 md:pb-0`.
- **Focused Auth/Fallback Pages**: Landing (`/`), `/login`, and `/offline` hide the app sidebar (`isAuthPage`) to avoid distraction.

---

## 3. Core Screen Flows & UI States

### A. Login & Dual-Track Registration (`/login`)
- **One-Tap Demo Access**: Prominent `⚡ Instant One-Tap Demo Login` CTA writes `passam_demo_session=true`, updates navigation listeners, and navigates to `/dashboard`.
- **Track-Aware Registration**: Switching `Education level` between `university` and `exam_prep` dynamically toggles fields (`University / institution` vs `School / institution`, `class_level`, `target_exam` for WAEC/NECO/JAMB).
- **Accessible Password Controls**: Password and confirm-password inputs include `Show password` / `Show confirm password` ARIA toggles and explicit mismatch validation.

### B. AI Study Hub (`/study` + `AIResponseContent`)
- Split workspace: left collapsible conversation history drawer (`1/20 SESSIONS`) + right streaming tutor thread.
- Composer accepts text prompts, `.txt`/`.md`/`.csv`/`.json` plain-text uploads, and browser `MediaRecorder` voice dictation (`/api/transcribe`).
- `AIResponseContent` (`src/components/ai-response-content.tsx`) normalizes streamed Markdown, repairs LLM table line-breaks/compact rows inside `.ai-response-table-wrap`, converts `\[...\]`/`\(...\)` to KaTeX math (`trust: false`, `strict: "ignore"`), and uses `aria-live="off"` during streaming to prevent screen-reader thrashing.

### C. Assessments & Flashcards (`/assessments`)
- Mode selector for **Flashcards** (keyboard-accessible 3D flip card with `Enter`/`Space`, `role="progressbar"` deck tracking), **Objective Quiz**, **Timed Written Test**, and **Mixed Exam** (`60%` objective / `40%` theory).
- Generation feedback renders explicit `role="status"` announcements (`Preparing your flashcard deck...`).

### D. Offline Quiz Lifecycle (`/quizzes`, `/take`, `/results`, `OfflineSyncProvider`)
- **Offline Pack List (`/quizzes`)**: Filterable by `All Modes`, `practice Mode`, `exam Mode`; shows downloaded packs (`IndexedDB`) with `Take Quiz` and delete controls, plus queued/synced attempts.
- **Quiz Runner (`/take?quiz=<id>`)**: Displays mode badge (`PRACTICE MODE` / `EXAM MODE`), `Autosaved locally` status, optional countdown timer (`MM:SS` in timed mode), `Save & Exit`, and `aria-pressed` option buttons.
- **Results (`/results?attempt=<clientAttemptId>`)**: Displays `Verified Score` (or waiting message for un-synced `exam` attempts whose keys stay server-side), percentage, grade, per-question review + explanation, and sync badge.
- **Persistent Sync Toast (`OfflineSyncProvider`)**: Bottom-right floating status pill (`Offline mode · Saved packs available`, `X attempt(s) saved on device`, `Syncing...`, or `Session expired. Sign in to sync`) with a manual **Sync now** button when online.

### E. Deterministic Planner & Analytics (`/study-plan`, `/analytics`)
- `/study-plan`: Configure exam date, weekly hours, and track (`university` / `exam_prep`), generate schedule blocks, mark sessions `done`/`skipped`, export `.ics`, or open printable schedule view.
- `/analytics`: 4 KPI summary cards (`Average Accuracy`, `Quizzes Completed`, `Study Streak`, `Weak Topics`), Recharts `BarChart` (`Topic Accuracy (%)`), Recharts `AreaChart` (`Daily Activity & Score Trend`), and `Weak Topics to Revisit` action cards.
