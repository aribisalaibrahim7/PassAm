# PassAm — Go-To-Market (GTM) Strategy

## Positioning

> **Do not position PassAm as "another AI homework chatbot."**
> **Position PassAm as an offline-first academic execution platform built for Nigerian mobile data realities: AI helps prepare & explain online, while Serwist + IndexedDB guarantees you can revise and take timed exams anywhere offline.**

---

## Phase 1: Campus & Exam-Center Beachhead (Months 1–3)

### Target Wedge
- **University STEM Departments** (`100L`–`300L` Computer Science, Engineering, and Physical Sciences across UNILAG, OAU, UI, UNN, ABU) where course codes (`CSC 301`, `MTH 201`) and objective/theory mid-semester tests are uniform.
- **High-Density JAMB/WAEC Tutorial Centers** in Lagos, Ibadan, Abuja, and Enugu looking for digital CBT practice without investing in local LAN servers.

### Acquisition Tactics
1. **Campus Pack Drops (Zero-Friction Onboarding)**:
   - Publish curated, downloadable offline quiz packs aligned to first-semester/JAMB core topics so students feel immediate offline value in under 2 minutes — even via Demo Mode first.
2. **Department Academic Rep Partnerships**:
   - Partner with class reps and faculty academic committees to distribute pre-exam sprint packs (`*.ics` revision schedules + offline drills) two weeks before mid-semesters and finals.
3. **30-Second Offline Proof Loop**:
   - Showcase the airplane-mode workflow on campus WhatsApp/Telegram channels and X/TikTok short clips (matching `docs/screenshots/offline-sync.gif`).

---

## Phase 2: Product-Led Loops & Educator Supply (Months 4–6)

1. **Educator CSV Pipeline (`/admin`)**:
   - Onboard private school teachers and tutorial-center tutors to upload their own past-question CSVs (`src/lib/admin/csv.ts`) and share published curriculum quizzes with their classes.
2. **Study Plan & Streak Retention**:
   - Daily streak reminders + weekly deterministic study plans keep students returning 4–6 days/week during exam windows, turning one-off quiz takers into habitual planners.
3. **Low-Data Referral Messaging**:
   - Emphasize measurable MB savings ("Download 1 quiz pack = < 50 KB vs streaming video explanations").

---

## Phase 3: Monetization Rollout (Months 7–12)

1. **Free Core Forever**: Starter offline packs, deterministic study planner, analytics, and capped daily AI usage (`ai_usage` quotas) stay free to maximize student adoption.
2. **Seasonal Exam Sprint Pass**: Align paid tiers to **JAMB UTME (Feb–Apr)**, **WAEC/NECO SSCE (Apr–Jun)**, and **University Semester Exam windows** via local Naira checkout (Paystack/Flutterwave integration planned).
3. **B2B School & Tutorial Center Licenses**: Sell termly seats covering `/admin` curation, exam-mode integrity, and cohort weak-topic analytics.

---

## Core GTM KPIs

- **Activation**: % of new signups who download at least 1 offline pack or complete 1 assessment within 24 hours.
- **Offline Usage Ratio**: % of quiz attempts completed while `offline` and synced later via `/api/v1/quiz-attempts/batch`.
- **7-Day & Exam-Window Retention**: % of learners maintaining a 3+ day streak or completing scheduled `study_sessions`.
- **Unit Economics**: Average AI inference cost per active student kept strictly below freemium/PassAm Plus ARPU via `ai_usage` daily limits and cached offline explanations.
