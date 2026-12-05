# PassAm — Database Design (`PostgreSQL` / Supabase)

PassAm uses Supabase PostgreSQL defined across [schema.sql](file:///c:/Users/Alabosi/Documents/Projects/PassAm/schema.sql) (v1 core dashboard tables) and migrations `0001_phase2_core.sql` through `0004_student_learning_tracks.sql`.

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : extends
    PROFILES ||--o{ QUIZ_ATTEMPTS : submits
    PROFILES ||--o{ STUDY_PLANS : owns
    PROFILES ||--o{ TUTOR_CONVERSATIONS : starts
    PROFILES ||--o{ AI_USAGE : tracks
    PROFILES ||--o{ AUDIT_LOGS : triggers
    SUBJECTS ||--o{ TOPICS : contains
    SUBJECTS ||--o{ QUIZZES : categorizes
    SUBJECTS ||--o{ RESOURCES : categorizes
    TOPICS ||--o{ QUESTIONS : tags
    QUIZZES ||--|{ QUESTIONS : contains
    QUIZZES ||--o{ QUIZZES : "versions (parent_quiz_id)"
    QUESTIONS ||--|| QUESTION_KEYS : "protects answer key"
    QUIZZES ||--o{ QUIZ_ATTEMPTS : "evaluated in"
    QUIZ_ATTEMPTS ||--|{ ATTEMPT_ANSWERS : records
    QUESTIONS ||--o{ ATTEMPT_ANSWERS : "answered by"
    STUDY_PLANS ||--|{ STUDY_SESSIONS : schedules
    TUTOR_CONVERSATIONS ||--|{ TUTOR_MESSAGES : stores
```

---

## 2. Table Specifications

### Identity & Legacy Portal Tables
| Table | Source | Key Columns & Constraints | RLS Policy Summary |
|---|---|---|---|
| `profiles` | `0001`, `0003`, `0004` | `id` (PK -> `auth.users`), `email`, `full_name`, `track` (`university` \| `exam_prep`), `university`, `class_level`, `target_exam`, `gpa_scale`, `current_gpa`, `target_gpa`, `timezone` (`Africa/Lagos`), `role` (`student` \| `admin`), `low_data_mode`, `is_active`, `study_streak`, `cards_mastered`, `survey_profile` (`jsonb`), `academic_goals` (`jsonb`) | Users view own; self-insert enforces `role = 'student'`; self-update prevents role escalation; admins manage all (`is_admin()`). |
| `recent_sessions` | `schema.sql` | `id` (`text` PK), `user_id` -> `auth.users`, `course`, `title`, `detail`, `time`, `created_at` | `auth.uid() = user_id` |
| `upcoming_events` | `schema.sql` | `id` (`text` PK), `user_id` -> `auth.users`, `title`, `type`, `time`, `duration` | `auth.uid() = user_id` |
| `chat_sessions` | `schema.sql` | `id` (`text` PK), `user_id` -> `auth.users`, `title`, `messages` (`jsonb`) | `auth.uid() = user_id` |

### Curriculum & Offline Pack Tables
| Table | Source | Key Columns & Constraints | RLS Policy Summary |
|---|---|---|---|
| `subjects` | `0001` | `id` (UUID PK), `slug` (`unique`), `title`, `track` (`university` \| `exam_prep` \| `both`), `description`, `position`, `is_published` | Readable if `is_published = true` or `is_admin()`; write admin-only. |
| `topics` | `0001` | `id` (UUID PK), `subject_id` -> `subjects`, `slug`, `title`, `position`, `unique (subject_id, slug)` | Readable if parent subject published or admin; write admin-only. |
| `resources` | `0001` | `id` (UUID PK), `subject_id`, `topic_id`, `title`, `type` (`note` \| `pdf` \| `link`), `content_md`, `storage_path`, `external_url`, `size_bytes`, `is_published` | Readable if `is_published = true` or `is_admin()`; write admin-only. |
| `quizzes` | `0001` | `id` (UUID PK), `subject_id`, `topic_id`, `title`, `mode` (`practice` \| `exam`), `status` (`draft` \| `published` \| `archived`), `version`, `parent_quiz_id`, `source` (`manual` \| `ai`), `owner_id`, `duration_seconds` | Read if published, owner, or admin; students can insert private AI drafts (`status = 'draft'`, `source = 'ai'`). |
| `questions` | `0001` | `id` (UUID PK), `quiz_id` -> `quizzes`, `topic_id`, `type` (`objective` \| `theory`), `prompt`, `options` (`jsonb`), `difficulty` (`easy` \| `medium` \| `hard`), `position` | Readable with accessible parent quiz; owners (draft) or admins can insert. |
| `question_keys` | `0001`, `0003` | `question_id` (PK -> `questions`), `correct_option`, `sample_answer`, `explanation` | **Withheld from students in `exam` mode**: `SELECT` only allowed if `is_admin()`, `owner_id = auth.uid()`, or `(status = 'published' AND mode = 'practice')`. |

### Idempotent Assessments, AI Quotas, Planner & Audit
| Table | Source | Key Columns & Constraints | RLS Policy Summary |
|---|---|---|---|
| `quiz_attempts` | `schema.sql`, `0001` | `id` (UUID PK), `user_id`, `client_attempt_id` (UUID), `quiz_id`, `course`, `title`, `type`, `grade`, `score`, `total`, `total_questions`, `percentage`, `started_at`, `submitted_at`, `received_at`, **`CONSTRAINT quiz_attempts_idempotency UNIQUE (user_id, client_attempt_id)`** | `auth.uid() = user_id or is_admin()` |
| `attempt_answers` | `0001` | `attempt_id` -> `quiz_attempts`, `question_id` -> `questions`, `selected_option`, `theory_answer`, `is_correct`, `time_spent_ms`, `PK (attempt_id, question_id)` | Accessible via owning `quiz_attempts` row or admin. |
| `tutor_conversations` | `0001` | `id` (`text` PK), `user_id`, `title`, `subject_id`, `topic_id`, `created_at`, `updated_at` | `auth.uid() = user_id or is_admin()` |
| `tutor_messages` | `0001` | `id` (UUID PK), `conversation_id`, `user_id`, `role` (`user` \| `assistant`), `content`, `provider` (`groq` \| `gemini`), `tokens` | `auth.uid() = user_id or is_admin()` |
| `ai_usage` | `0001` | `user_id`, `day` (`date`), `requests`, `tokens`, `PK (user_id, day)` | Read own/admin; mutated only via `increment_ai_usage` `SECURITY DEFINER` RPC. |
| `study_plans` | `0002` | `id` (UUID PK), `user_id`, `title`, `track`, `exam_date`, `weekly_hours`, `free_slots` (`jsonb`), `status`, `rationale` | `auth.uid() = user_id or is_admin()` |
| `study_sessions` | `0002` | `id` (UUID PK), `plan_id` -> `study_plans`, `user_id`, `subject_id`, `topic_id`, `title`, `session_type`, `starts_at`, `ends_at`, `status`, `notes` | `auth.uid() = user_id or is_admin()` |
| `audit_logs` | `0003` | `id` (UUID PK), `actor_id`, `action`, `entity`, `entity_id`, `details` (`jsonb`), `created_at` | Admin-only read and insert (`is_admin()`). |

---

## 3. SQL Views (`0002_phase4_planner_analytics.sql`)

Both views specify **`WITH (security_invoker = on)`** so Postgres always enforces caller RLS (`quiz_attempts`):
- **`topic_performance`**: Joins `attempt_answers` -> `quiz_attempts` -> `questions` -> `topics` -> `subjects`, returning `attempts_count`, `correct_count`, `accuracy_pct`, and `last_practiced_at` per user & topic.
- **`daily_activity`**: Groups `quiz_attempts` by `(timezone('Africa/Lagos', coalesce(submitted_at, time, created_at)))::date`, returning daily `attempts_count`, `questions_answered`, and `avg_percentage`.

---

## 4. Database Functions & RPCs

1. **`handle_new_user()`** (`0001` + `0004`): `AFTER INSERT ON auth.users` trigger populating `profiles` (including `track`, `class_level`, `target_exam`, `university`, `gpa_scale`) with `ON CONFLICT (id) DO NOTHING`.
2. **`is_admin()`** (`0001`): `STABLE SECURITY DEFINER` helper checking `profiles.role = 'admin'` for `auth.uid()`.
3. **`increment_ai_usage(p_daily_limit, p_tokens)`** (`0001`): Acquires row-level lock (`FOR UPDATE`) on `(auth.uid(), current_utc_date)` in `ai_usage` and returns `(allowed, requests_used, daily_limit)`.
4. **`submit_quiz_attempt(p_client_attempt_id, p_quiz_id, p_started_at, p_submitted_at, p_answers)`** (`0001`):
   - Validates `auth.uid()` and quiz accessibility (`published`, owner, or admin; raises `P0002` if missing).
   - Performs a fast-path check for `(v_user_id, p_client_attempt_id)`.
   - Grades objective answers server-side against `question_keys` (`>=75% A`, `>=60% B`, `>=45% C`, `<45% F`).
   - Inserts into `quiz_attempts` with `ON CONFLICT (user_id, client_attempt_id) DO NOTHING RETURNING id INTO v_attempt_id`.
   - If `v_attempt_id IS NULL` (concurrent duplicate conflict), explicitly runs `SELECT id, score, COALESCE(total_questions, total), percentage, grade INTO v_existing` and returns `{ duplicate: true, attempt_id, score, total, percentage, grade }`.
