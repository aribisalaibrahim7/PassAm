# PassAm — Privacy Policy

*Effective Date: December 5, 2026*  
*Designed in alignment with the **Nigeria Data Protection Act (NDPA) 2023** and data-minimization best practices for secondary-school and university learners.*

---

## 1. Overview

PassAm ("we", "our", "the Platform") operates an offline-first academic study and exam-preparation Progressive Web App. This Privacy Policy explains what information is collected, how it is stored across your device and our cloud infrastructure, and the rights you hold over your academic data.

---

## 2. Information We Collect

### A. Account & Academic Profile (`profiles`)
- Email address and full name (or chosen display name).
- Academic track (`university` or `exam_prep`), institution/school name, class level (`SS1`–`SS3`), target exam (`WAEC`, `NECO`, `JAMB`), GPA scale/targets (`4.0`/`5.0`), and timezone (default `Africa/Lagos`).
- Diagnostic learning preferences (`survey_profile`) and weekly study goals (`academic_goals`).

### B. Learning Activity & Assessment Data
- Quiz attempts (`quiz_attempts`, `attempt_answers`), study plans and scheduled sessions (`study_plans`, `study_sessions`), AI tutor conversation history (`tutor_conversations`, `tutor_messages`), and daily AI quota counters (`ai_usage`).
- Uploaded plain-text study files (`.txt`, `.md`, `.csv`, `.json`) attached to tutor chats and temporary audio recordings submitted for speech-to-text transcription.

### C. On-Device Offline Storage (`IndexedDB` & `localStorage`)
- When using offline packs or **Demo Mode** (`passam_demo_session`), PassAm stores downloaded quizzes, notes, in-progress answers, pending sync outbox entries (`passam_offline_v1` IndexedDB), and UI state (`passam_sidebar_collapsed`) locally on your device.
- **Demo Mode does not require registration** and keeps demo profile/quiz activity strictly on your browser without writing student PII to production database tables.

---

## 3. How We Use Information

1. **Deliver Core Study Features**: Authenticate sessions, grade assessments, compute topic mastery (`topic_performance`), and build deterministic study plans.
2. **Generate AI Explanations & Search**: Forward explicit tutor prompts, attached text excerpts, search queries, or voice recordings server-side to configured inference/search providers (**Groq**, **Google Gemini**, **Deepgram**, **Exa AI**) strictly to fulfill your request.
3. **Reliability & Abuse Prevention**: Enforce sliding-window rate limits, daily AI quotas, cookie size guards, and administrative audit logs (`audit_logs`) for content moderation.

We **do not sell** student personal data or run third-party advertising trackers.

---

## 4. Sub-Processors & Hosting

- **Supabase (PostgreSQL & Auth)**: Stores authenticated user accounts, profiles, curriculum data, quiz attempts, study plans, and tutor history protected by Row Level Security (RLS).
- **Vercel**: Hosts Next.js application routes and serverless API handlers.
- **AI & Search APIs**: Groq, Google Gemini, Deepgram, and Exa AI process user-initiated tutor/assessment/transcription/search requests over encrypted server-side connections.

---

## 5. Data Retention, Deletion & User Rights (NDPA 2023)

- **Access & Portability**: Students can inspect analytics, export schedules in `.ics` format, and review past attempts directly inside the app.
- **On-Device Purge**: Students can inspect cached storage or clear local packs/cache at any time via `/profile` ("Purge Local Cache") or browser site storage controls.
- **Account Deletion**: Deleting an account from `auth.users` cascades (`ON DELETE CASCADE`) cleanly across user-owned tables (`profiles`, `quiz_attempts`, `attempt_answers`, `study_plans`, `study_sessions`, `tutor_conversations`, `tutor_messages`, `ai_usage`).
- **Minors & Secondary Candidates**: We collect only minimal academic metadata (`class_level`, `target_exam`) needed for syllabus personalization. Guardians or school administrators managing `exam_prep` learners may request data export or deletion via the deployment operator contact channel.
