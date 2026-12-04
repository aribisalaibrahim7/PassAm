-- PassAm Phase 2 Unified Database Migration
-- Non-destructive migration adding profiles, curriculum, versioned quizzes,
-- protected answer keys, idempotent quiz_attempts, attempt_answers, tutor history, and ai_usage.

create extension if not exists pgcrypto;

-- ── 1. Profiles (1:1 with auth.users) ─────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  full_name text not null default 'Student',
  track text not null default 'university' check (track in ('university', 'exam_prep')),
  university text not null default '',
  class_level text not null default '',
  target_exam text not null default '',
  gpa_scale text not null default '5.0',
  current_gpa text not null default '0.00',
  target_gpa text not null default '0.00',
  timezone text not null default 'Africa/Lagos',
  role text not null default 'student' check (role in ('student', 'admin')),
  low_data_mode boolean not null default false,
  study_streak integer not null default 0,
  last_study_date text not null default '',
  cards_mastered integer not null default 0,
  survey_profile jsonb,
  academic_goals jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.profiles enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile"
on public.profiles for select
using (auth.uid() = id or public.is_admin());

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
on public.profiles for insert
with check (auth.uid() = id and role = 'student');

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
on public.profiles for update
using (auth.uid() = id or public.is_admin())
with check (
  (auth.uid() = id and role = (select p.role from public.profiles p where p.id = auth.uid()))
  or public.is_admin()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (
    id, email, full_name, university, gpa_scale, current_gpa, target_gpa
  )
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'name', split_part(coalesce(new.email, 'Student'), '@', 1)),
    coalesce(new.raw_user_meta_data->>'university', ''),
    coalesce(new.raw_user_meta_data->>'gpa_scale', '5.0'),
    coalesce(new.raw_user_meta_data->>'current_gpa', '0.00'),
    coalesce(new.raw_user_meta_data->>'target_gpa', '0.00')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── 2. Curriculum Taxonomy: Subjects & Topics ─────────────────────────────────
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  track text not null default 'both' check (track in ('university', 'exam_prep', 'both')),
  description text not null default '',
  position integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.subjects enable row level security;

drop policy if exists "Published subjects are readable by authenticated users" on public.subjects;
create policy "Published subjects are readable by authenticated users"
on public.subjects for select
using (is_published = true or public.is_admin());

drop policy if exists "Admins manage subjects" on public.subjects;
create policy "Admins manage subjects"
on public.subjects for all
using (public.is_admin())
with check (public.is_admin());

create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  slug text not null,
  title text not null,
  position integer not null default 0,
  created_at timestamptz not null default timezone('utc'::text, now()),
  unique (subject_id, slug)
);

alter table public.topics enable row level security;

drop policy if exists "Topics of published subjects are readable" on public.topics;
create policy "Topics of published subjects are readable"
on public.topics for select
using (
  exists (
    select 1 from public.subjects s
    where s.id = subject_id and (s.is_published = true or public.is_admin())
  )
);

drop policy if exists "Admins manage topics" on public.topics;
create policy "Admins manage topics"
on public.topics for all
using (public.is_admin())
with check (public.is_admin());

create index if not exists idx_topics_subject_id on public.topics(subject_id);

-- ── 3. Curated Study Resources ────────────────────────────────────────────────
create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid references public.subjects(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  title text not null,
  type text not null default 'note' check (type in ('note', 'pdf', 'link')),
  content_md text,
  storage_path text,
  external_url text,
  size_bytes integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.resources enable row level security;

drop policy if exists "Published resources are readable" on public.resources;
create policy "Published resources are readable"
on public.resources for select
using (is_published = true or public.is_admin());

drop policy if exists "Admins manage resources" on public.resources;
create policy "Admins manage resources"
on public.resources for all
using (public.is_admin())
with check (public.is_admin());

create index if not exists idx_resources_subject_topic on public.resources(subject_id, topic_id);

-- ── 4. Versioned Quizzes, Questions & Protected Answer Keys ───────────────────
create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid references public.subjects(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  title text not null,
  mode text not null default 'practice' check (mode in ('practice', 'exam')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  version integer not null default 1,
  parent_quiz_id uuid references public.quizzes(id) on delete set null,
  source text not null default 'manual' check (source in ('manual', 'ai')),
  owner_id uuid references auth.users(id) on delete cascade,
  duration_seconds integer,
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.quizzes enable row level security;

drop policy if exists "Users read published quizzes or own drafts" on public.quizzes;
create policy "Users read published quizzes or own drafts"
on public.quizzes for select
using (status = 'published' or owner_id = auth.uid() or public.is_admin());

drop policy if exists "Students create private AI drafts" on public.quizzes;
create policy "Students create private AI drafts"
on public.quizzes for insert
with check (
  (owner_id = auth.uid() and status = 'draft' and source = 'ai')
  or public.is_admin()
);

drop policy if exists "Admins manage all quizzes" on public.quizzes;
create policy "Admins manage all quizzes"
on public.quizzes for all
using (public.is_admin())
with check (public.is_admin());

create index if not exists idx_quizzes_subject_status on public.quizzes(subject_id, status);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  topic_id uuid references public.topics(id) on delete set null,
  type text not null default 'objective' check (type in ('objective', 'theory')),
  prompt text not null,
  options jsonb not null default '[]'::jsonb,
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  position integer not null default 0
);

alter table public.questions enable row level security;

drop policy if exists "Questions readable with accessible quiz" on public.questions;
create policy "Questions readable with accessible quiz"
on public.questions for select
using (
  exists (
    select 1 from public.quizzes q
    where q.id = quiz_id
      and (q.status = 'published' or q.owner_id = auth.uid() or public.is_admin())
  )
);

drop policy if exists "Owners and admins insert questions" on public.questions;
create policy "Owners and admins insert questions"
on public.questions for insert
with check (
  exists (
    select 1 from public.quizzes q
    where q.id = quiz_id
      and ((q.owner_id = auth.uid() and q.status = 'draft') or public.is_admin())
  )
);

drop policy if exists "Admins manage questions" on public.questions;
create policy "Admins manage questions"
on public.questions for all
using (public.is_admin())
with check (public.is_admin());

create index if not exists idx_questions_quiz_id on public.questions(quiz_id, position);

create table if not exists public.question_keys (
  question_id uuid primary key references public.questions(id) on delete cascade,
  correct_option integer,
  sample_answer text,
  explanation text not null default ''
);

alter table public.question_keys enable row level security;

-- Exam-mode keys never leave the server for students
drop policy if exists "Answer keys readable only for practice quizzes or owners/admins" on public.question_keys;
create policy "Answer keys readable only for practice quizzes or owners/admins"
on public.question_keys for select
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

drop policy if exists "Owners and admins insert answer keys" on public.question_keys;
create policy "Owners and admins insert answer keys"
on public.question_keys for insert
with check (
  exists (
    select 1
    from public.questions qs
    join public.quizzes q on q.id = qs.quiz_id
    where qs.id = question_id
      and ((q.owner_id = auth.uid() and q.status = 'draft') or public.is_admin())
  )
);

-- ── 5. Quiz Attempts (Upgraded for Idempotency) & Attempt Answers ─────────────
create table if not exists public.quiz_attempts (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  course text not null default 'General',
  title text not null default 'Quiz',
  type text not null default 'Quiz',
  grade text not null default 'F',
  score integer not null default 0,
  total integer not null default 0,
  percentage integer not null default 0,
  time timestamptz default timezone('utc'::text, now()) not null,
  created_at timestamptz default timezone('utc'::text, now()) not null
);

alter table public.quiz_attempts
  add column if not exists client_attempt_id uuid,
  add column if not exists quiz_id uuid references public.quizzes(id) on delete set null,
  add column if not exists total_questions integer,
  add column if not exists started_at timestamptz,
  add column if not exists submitted_at timestamptz,
  add column if not exists received_at timestamptz not null default timezone('utc'::text, now());

-- Backfill total_questions for existing rows if needed
update public.quiz_attempts set total_questions = total where total_questions is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'quiz_attempts_idempotency'
  ) then
    alter table public.quiz_attempts
      add constraint quiz_attempts_idempotency unique (user_id, client_attempt_id);
  end if;
end $$;

alter table public.quiz_attempts enable row level security;

drop policy if exists "Users can perform all actions on their own quiz attempts" on public.quiz_attempts;
create policy "Users can perform all actions on their own quiz attempts"
on public.quiz_attempts for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

create index if not exists idx_quiz_attempts_user_id on public.quiz_attempts(user_id);

create table if not exists public.attempt_answers (
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  selected_option integer,
  theory_answer text,
  is_correct boolean,
  time_spent_ms integer not null default 0,
  primary key (attempt_id, question_id)
);

alter table public.attempt_answers enable row level security;

drop policy if exists "Users access their own attempt answers" on public.attempt_answers;
create policy "Users access their own attempt answers"
on public.attempt_answers for all
using (
  exists (
    select 1 from public.quiz_attempts qa
    where qa.id = attempt_id and (qa.user_id = auth.uid() or public.is_admin())
  )
)
with check (
  exists (
    select 1 from public.quiz_attempts qa
    where qa.id = attempt_id and (qa.user_id = auth.uid() or public.is_admin())
  )
);

-- ── 6. Tutor Conversations, Messages & Daily AI Quotas ────────────────────────
create table if not exists public.tutor_conversations (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New Chat',
  subject_id uuid references public.subjects(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.tutor_conversations enable row level security;

drop policy if exists "Users manage their own tutor conversations" on public.tutor_conversations;
create policy "Users manage their own tutor conversations"
on public.tutor_conversations for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

create table if not exists public.tutor_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id text not null references public.tutor_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  provider text not null default 'groq',
  tokens integer not null default 0,
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.tutor_messages enable row level security;

drop policy if exists "Users manage their own tutor messages" on public.tutor_messages;
create policy "Users manage their own tutor messages"
on public.tutor_messages for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

create index if not exists idx_tutor_messages_conv on public.tutor_messages(conversation_id, created_at);

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default (timezone('utc'::text, now()))::date,
  requests integer not null default 0,
  tokens integer not null default 0,
  primary key (user_id, day)
);

alter table public.ai_usage enable row level security;

drop policy if exists "Users read own AI usage" on public.ai_usage;
create policy "Users read own AI usage"
on public.ai_usage for select
using (auth.uid() = user_id or public.is_admin());

-- Atomic quota check & increment RPC
create or replace function public.increment_ai_usage(
  p_daily_limit integer default 30,
  p_tokens integer default 0
)
returns table (allowed boolean, requests_used integer, daily_limit integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_today date := (timezone('utc'::text, now()))::date;
  v_requests integer;
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  insert into public.ai_usage (user_id, day, requests, tokens)
  values (v_user_id, v_today, 0, 0)
  on conflict (user_id, day) do nothing;

  select u.requests into v_requests
  from public.ai_usage u
  where u.user_id = v_user_id and u.day = v_today
  for update;

  if v_requests >= p_daily_limit then
    return query select false, v_requests, p_daily_limit;
    return;
  end if;

  update public.ai_usage
  set requests = requests + 1,
      tokens = tokens + greatest(p_tokens, 0)
  where user_id = v_user_id and day = v_today
  returning requests into v_requests;

  return query select true, v_requests, p_daily_limit;
end;
$$;

-- ── 7. Idempotent Server-Authoritative Quiz Scoring RPC ───────────────────────
create or replace function public.submit_quiz_attempt(
  p_client_attempt_id uuid,
  p_quiz_id uuid,
  p_started_at timestamptz,
  p_submitted_at timestamptz,
  p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_quiz record;
  v_existing record;
  v_attempt_id uuid;
  v_total integer := 0;
  v_score integer := 0;
  v_percentage integer := 0;
  v_grade text := 'F';
  v_q record;
  v_ans jsonb;
  v_selected integer;
  v_theory text;
  v_time_ms integer;
  v_is_correct boolean;
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select q.id, q.title, q.mode, q.status, q.owner_id
  into v_quiz
  from public.quizzes q
  where q.id = p_quiz_id
    and (q.status = 'published' or q.owner_id = v_user_id or public.is_admin());

  if not found then
    raise exception 'Quiz not found or not accessible' using errcode = 'P0002';
  end if;

  -- Fast-path duplicate check
  select id, score, coalesce(total_questions, total) as total_q, percentage, grade
  into v_existing
  from public.quiz_attempts
  where user_id = v_user_id and client_attempt_id = p_client_attempt_id;

  if found then
    return jsonb_build_object(
      'attempt_id', v_existing.id,
      'client_attempt_id', p_client_attempt_id,
      'duplicate', true,
      'score', v_existing.score,
      'total', v_existing.total_q,
      'percentage', v_existing.percentage,
      'grade', v_existing.grade
    );
  end if;

  -- Compute score server-side from question_keys
  for v_q in
    select qs.id, qs.type, qk.correct_option
    from public.questions qs
    left join public.question_keys qk on qk.question_id = qs.id
    where qs.quiz_id = p_quiz_id
    order by qs.position asc
  loop
    v_total := v_total + 1;
    v_selected := null;
    v_theory := null;
    v_is_correct := null;

    select elem into v_ans
    from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) elem
    where (elem->>'question_id')::uuid = v_q.id
    limit 1;

    if v_q.type = 'objective' then
      if v_ans is not null and (v_ans->>'selected_option') is not null then
        v_selected := (v_ans->>'selected_option')::integer;
        v_is_correct := (v_selected = v_q.correct_option);
        if v_is_correct then
          v_score := v_score + 1;
        end if;
      else
        v_is_correct := false;
      end if;
    else
      if v_ans is not null and (v_ans->>'theory_answer') is not null then
        v_theory := v_ans->>'theory_answer';
      end if;
    end if;
  end loop;

  if v_total > 0 then
    v_percentage := round((v_score::numeric / v_total::numeric) * 100);
  end if;

  v_grade := case
    when v_percentage >= 75 then 'A'
    when v_percentage >= 60 then 'B'
    when v_percentage >= 45 then 'C'
    else 'F'
  end;

  insert into public.quiz_attempts (
    user_id, client_attempt_id, quiz_id, course, title, type,
    grade, score, total, total_questions, percentage,
    started_at, submitted_at, received_at, time
  )
  values (
    v_user_id, p_client_attempt_id, p_quiz_id, 'Curriculum', v_quiz.title, initcap(v_quiz.mode),
    v_grade, v_score, v_total, v_total, v_percentage,
    p_started_at, p_submitted_at, timezone('utc'::text, now()), coalesce(p_submitted_at, timezone('utc'::text, now()))
  )
  on conflict (user_id, client_attempt_id) do nothing
  returning id into v_attempt_id;

  -- Handle concurrent race condition on the unique constraint
  if v_attempt_id is null then
    select id, score, coalesce(total_questions, total) as total_q, percentage, grade
    into v_existing
    from public.quiz_attempts
    where user_id = v_user_id and client_attempt_id = p_client_attempt_id;

    return jsonb_build_object(
      'attempt_id', v_existing.id,
      'client_attempt_id', p_client_attempt_id,
      'duplicate', true,
      'score', v_existing.score,
      'total', v_existing.total_q,
      'percentage', v_existing.percentage,
      'grade', v_existing.grade
    );
  end if;

  -- Persist individual question answers
  for v_q in
    select qs.id, qs.type, qk.correct_option
    from public.questions qs
    left join public.question_keys qk on qk.question_id = qs.id
    where qs.quiz_id = p_quiz_id
  loop
    v_selected := null;
    v_theory := null;
    v_time_ms := 0;
    v_is_correct := null;

    select elem into v_ans
    from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) elem
    where (elem->>'question_id')::uuid = v_q.id
    limit 1;

    if v_ans is not null then
      if (v_ans->>'selected_option') is not null then
        v_selected := (v_ans->>'selected_option')::integer;
      end if;
      v_theory := v_ans->>'theory_answer';
      v_time_ms := coalesce((v_ans->>'time_spent_ms')::integer, 0);
    end if;

    if v_q.type = 'objective' then
      v_is_correct := (v_selected is not null and v_selected = v_q.correct_option);
    end if;

    insert into public.attempt_answers (
      attempt_id, question_id, selected_option, theory_answer, is_correct, time_spent_ms
    )
    values (
      v_attempt_id, v_q.id, v_selected, v_theory, v_is_correct, greatest(v_time_ms, 0)
    )
    on conflict (attempt_id, question_id) do nothing;
  end loop;

  return jsonb_build_object(
    'attempt_id', v_attempt_id,
    'client_attempt_id', p_client_attempt_id,
    'duplicate', false,
    'score', v_score,
    'total', v_total,
    'percentage', v_percentage,
    'grade', v_grade
  );
end;
$$;
