-- PassAm Phase 1-3 Expansion: Intelligent Onboarding, Institution Directory,
-- My Curriculum (Syllabi), Adaptive Learning Engine, Revision Schedule & Assessment Blueprints

-- ── 1. Nigerian Institution Directory & Grading Profiles ──────────────────────
create table if not exists public.institutions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  short_name text not null default '',
  aliases text[] not null default '{}',
  category text not null check (category in ('university', 'polytechnic', 'college_of_education', 'nursing_health', 'secondary', 'exam_board')),
  ownership text not null default 'federal' check (ownership in ('federal', 'state', 'private', 'public', 'unknown')),
  state text not null default '',
  regulator text not null default 'manual' check (regulator in ('NUC', 'NBTE', 'NCCE', 'SUBEB', 'EXAM_BOARD', 'manual')),
  website text not null default '',
  is_verified boolean not null default false,
  submitted_by uuid references auth.users(id) on delete set null,
  source_url text not null default '',
  last_synced_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_institutions_category_state on public.institutions(category, state);
create index if not exists idx_institutions_name on public.institutions(name);

alter table public.institutions enable row level security;

drop policy if exists "Verified or own submitted institutions are readable" on public.institutions;
create policy "Verified or own submitted institutions are readable"
on public.institutions for select
using (is_verified = true or submitted_by = auth.uid() or public.is_admin());

drop policy if exists "Students can submit unlisted institutions" on public.institutions;
create policy "Students can submit unlisted institutions"
on public.institutions for insert
with check (
  (submitted_by = auth.uid() and is_verified = false)
  or public.is_admin()
);

drop policy if exists "Admins manage institutions" on public.institutions;
create policy "Admins manage institutions"
on public.institutions for all
using (public.is_admin())
with check (public.is_admin());

create table if not exists public.academic_programmes (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  name text not null,
  faculty text not null default '',
  department text not null default '',
  degree_type text not null default 'B.Sc.',
  duration_years integer not null default 4,
  level_prefix text not null default 'L',
  is_verified boolean not null default true,
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.academic_programmes enable row level security;

drop policy if exists "Verified academic programmes are readable" on public.academic_programmes;
create policy "Verified academic programmes are readable"
on public.academic_programmes for select
using (is_verified = true or public.is_admin());

drop policy if exists "Admins manage academic programmes" on public.academic_programmes;
create policy "Admins manage academic programmes"
on public.academic_programmes for all
using (public.is_admin())
with check (public.is_admin());

create table if not exists public.academic_levels (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid references public.institutions(id) on delete cascade,
  programme_id uuid references public.academic_programmes(id) on delete cascade,
  code text not null,
  label text not null,
  position integer not null default 0
);

alter table public.academic_levels enable row level security;

drop policy if exists "Academic levels are readable" on public.academic_levels;
create policy "Academic levels are readable"
on public.academic_levels for select
using (true);

drop policy if exists "Admins manage academic levels" on public.academic_levels;
create policy "Admins manage academic levels"
on public.academic_levels for all
using (public.is_admin())
with check (public.is_admin());

create table if not exists public.grading_profiles (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid references public.institutions(id) on delete cascade,
  programme_id uuid references public.academic_programmes(id) on delete set null,
  name text not null,
  max_scale numeric not null default 5.0,
  grade_bands jsonb not null default '[]'::jsonb,
  classifications jsonb not null default '[]'::jsonb,
  effective_session text not null default '2025/2026',
  is_verified boolean not null default true,
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.grading_profiles enable row level security;

drop policy if exists "Grading profiles are readable" on public.grading_profiles;
create policy "Grading profiles are readable"
on public.grading_profiles for select
using (is_verified = true or public.is_admin());

drop policy if exists "Admins manage grading profiles" on public.grading_profiles;
create policy "Admins manage grading profiles"
on public.grading_profiles for all
using (public.is_admin())
with check (public.is_admin());

-- ── 2. Extend Profiles for 5-Category Academic Profiling ──────────────────────
alter table public.profiles
  add column if not exists student_category text not null default 'university'
    check (student_category in ('university', 'secondary', 'external_exam', 'polytechnic', 'college_of_education')),
  add column if not exists institution_id uuid references public.institutions(id) on delete set null,
  add column if not exists programme_id uuid references public.academic_programmes(id) on delete set null,
  add column if not exists academic_level text not null default '',
  add column if not exists semester text not null default '',
  add column if not exists completed_credits numeric not null default 0,
  add column if not exists remaining_credits numeric not null default 0,
  add column if not exists target_standing text not null default '',
  add column if not exists exam_date text not null default '',
  add column if not exists exam_subjects jsonb not null default '[]'::jsonb;

-- ── 3. Student Goals & Courses ────────────────────────────────────────────────
create table if not exists public.student_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  student_category text not null default 'university',
  goal_type text not null default 'cgpa',
  target_value text not null default '',
  current_value text not null default '',
  completed_credits numeric not null default 0,
  remaining_credits numeric not null default 0,
  exam_date text not null default '',
  weekly_hours integer not null default 10,
  subject_targets jsonb not null default '{}'::jsonb,
  assumptions jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active', 'achieved', 'archived')),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.student_goals enable row level security;

drop policy if exists "Users manage their own student goals" on public.student_goals;
create policy "Users manage their own student goals"
on public.student_goals for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

create index if not exists idx_student_goals_user on public.student_goals(user_id, status);

create table if not exists public.student_courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_code text not null default '',
  title text not null,
  credit_units integer not null default 3,
  semester text not null default '',
  target_grade text not null default 'A',
  current_score numeric,
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.student_courses enable row level security;

drop policy if exists "Users manage their own student courses" on public.student_courses;
create policy "Users manage their own student courses"
on public.student_courses for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

-- ── 4. My Curriculum: Syllabi & Extracted Topics ──────────────────────────────
create table if not exists public.syllabus_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  student_course_id uuid references public.student_courses(id) on delete set null,
  institution_id uuid references public.institutions(id) on delete set null,
  academic_level text not null default '',
  course_code text not null default '',
  course_title text not null,
  source_type text not null default 'paste' check (source_type in ('pdf', 'docx', 'txt', 'paste')),
  original_filename text not null default '',
  storage_path text,
  raw_text text not null default '',
  extraction_confidence numeric not null default 1.0,
  extraction_warnings jsonb not null default '[]'::jsonb,
  approval_status text not null default 'draft' check (approval_status in ('draft', 'approved', 'archived')),
  version integer not null default 1,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.syllabus_documents enable row level security;

drop policy if exists "Users manage their own syllabi" on public.syllabus_documents;
create policy "Users manage their own syllabi"
on public.syllabus_documents for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

create index if not exists idx_syllabus_documents_user on public.syllabus_documents(user_id, approval_status);

create table if not exists public.syllabus_topics (
  id uuid primary key default gen_random_uuid(),
  syllabus_id uuid not null references public.syllabus_documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_topic_id uuid references public.syllabus_topics(id) on delete cascade,
  title text not null,
  subtopics jsonb not null default '[]'::jsonb,
  learning_objectives jsonb not null default '[]'::jsonb,
  prerequisite_topic_ids jsonb not null default '[]'::jsonb,
  position integer not null default 0,
  confidence numeric not null default 1.0,
  needs_review boolean not null default false,
  is_completed boolean not null default false,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.syllabus_topics enable row level security;

drop policy if exists "Users manage their own syllabus topics" on public.syllabus_topics;
create policy "Users manage their own syllabus topics"
on public.syllabus_topics for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

create index if not exists idx_syllabus_topics_doc on public.syllabus_topics(syllabus_id, position);

-- ── 5. Adaptive Learning Engine: Mastery, Recommendations & Revision ──────────
create table if not exists public.topic_mastery (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_key text not null,
  syllabus_topic_id uuid references public.syllabus_topics(id) on delete cascade,
  topic_id uuid references public.topics(id) on delete cascade,
  topic_title text not null,
  course_title text not null default '',
  mastery_score numeric not null default 0,
  attempts_count integer not null default 0,
  correct_count integer not null default 0,
  evidence_sessions integer not null default 0,
  avg_confidence numeric not null default 0,
  current_difficulty text not null default 'medium' check (current_difficulty in ('easy', 'medium', 'hard')),
  is_mastered boolean not null default false,
  misconceptions jsonb not null default '[]'::jsonb,
  last_assessed_at timestamptz,
  updated_at timestamptz not null default timezone('utc'::text, now()),
  unique (user_id, topic_key)
);

alter table public.topic_mastery enable row level security;

drop policy if exists "Users manage their own topic mastery" on public.topic_mastery;
create policy "Users manage their own topic mastery"
on public.topic_mastery for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

create table if not exists public.learning_recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_key text not null,
  action_type text not null,
  title text not null,
  reason text not null,
  priority integer not null default 50,
  estimated_minutes integer not null default 20,
  status text not null default 'pending' check (status in ('pending', 'completed', 'dismissed')),
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.learning_recommendations enable row level security;

drop policy if exists "Users manage their own learning recommendations" on public.learning_recommendations;
create policy "Users manage their own learning recommendations"
on public.learning_recommendations for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

create table if not exists public.revision_schedule (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_type text not null default 'topic' check (item_type in ('topic', 'flashcard', 'missed_question')),
  topic_key text not null,
  title text not null,
  front_text text not null default '',
  back_text text not null default '',
  ease_factor numeric not null default 2.5,
  interval_days integer not null default 1,
  repetitions integer not null default 0,
  missed_count integer not null default 0,
  due_at timestamptz not null default timezone('utc'::text, now()),
  last_reviewed_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.revision_schedule enable row level security;

drop policy if exists "Users manage their own revision schedule" on public.revision_schedule;
create policy "Users manage their own revision schedule"
on public.revision_schedule for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

create index if not exists idx_revision_schedule_due on public.revision_schedule(user_id, due_at);

-- ── 6. Assessment Blueprints & Marking Rubrics ────────────────────────────────
create table if not exists public.assessment_blueprints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  student_category text not null default 'university',
  objective_pct integer not null default 100 check (objective_pct >= 0 and objective_pct <= 100),
  theory_pct integer not null default 0 check (theory_pct >= 0 and theory_pct <= 100),
  question_count integer not null default 20,
  duration_minutes integer not null default 30,
  rules jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.assessment_blueprints enable row level security;

drop policy if exists "Assessment blueprints readable by owner or template" on public.assessment_blueprints;
create policy "Assessment blueprints readable by owner or template"
on public.assessment_blueprints for select
using (user_id is null or user_id = auth.uid() or public.is_admin());

drop policy if exists "Users manage own assessment blueprints" on public.assessment_blueprints;
create policy "Users manage own assessment blueprints"
on public.assessment_blueprints for all
using (user_id = auth.uid() or public.is_admin())
with check (user_id = auth.uid() or public.is_admin());

create table if not exists public.assessment_rubrics (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions(id) on delete cascade,
  max_marks integer not null default 10,
  criteria jsonb not null default '[]'::jsonb,
  sample_points jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.assessment_rubrics enable row level security;

drop policy if exists "Rubrics readable only for practice quizzes or owners/admins" on public.assessment_rubrics;
create policy "Rubrics readable only for practice quizzes or owners/admins"
on public.assessment_rubrics for select
using (
  exists (
    select 1
    from public.questions qs
    join public.quizzes q on q.id = qs.quiz_id
    where qs.id = question_id
      and (
        public.is_admin()
        or q.owner_id = auth.uid()
        or (q.status = 'published' and q.mode = 'practice')
      )
  )
);

-- ── 7. Learning & Notification Preferences ────────────────────────────────────
create table if not exists public.learning_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preferred_formats jsonb not null default '["worked_examples","active_recall"]'::jsonb,
  preferred_study_time text not null default 'evening',
  daily_target_minutes integer not null default 45,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.learning_preferences enable row level security;

drop policy if exists "Users manage own learning preferences" on public.learning_preferences;
create policy "Users manage own learning preferences"
on public.learning_preferences for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_revision_reminders boolean not null default true,
  exam_countdown_alerts boolean not null default true,
  reminder_hour integer not null default 18,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.notification_preferences enable row level security;

drop policy if exists "Users manage own notification preferences" on public.notification_preferences;
create policy "Users manage own notification preferences"
on public.notification_preferences for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());
