-- PassAm Phase 4 Migration: Study Plans, Scheduled Sessions & Analytics Views

-- ── 1. Study Plans & Scheduled Sessions ───────────────────────────────────────
create table if not exists public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  track text not null default 'university' check (track in ('university', 'exam_prep')),
  exam_date date not null,
  weekly_hours numeric(4,1) not null default 10.0,
  free_slots jsonb not null default '[]'::jsonb,
  status text not null default 'active' check (status in ('active', 'archived')),
  rationale text not null default '',
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.study_plans enable row level security;

drop policy if exists "Users manage their own study plans" on public.study_plans;
create policy "Users manage their own study plans"
on public.study_plans for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

create index if not exists idx_study_plans_user_id on public.study_plans(user_id, created_at desc);

create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.study_plans(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  title text not null,
  session_type text not null default 'study' check (session_type in ('study', 'quiz_checkpoint', 'weak_topic_revisit')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'done', 'skipped', 'rescheduled')),
  notes text not null default '',
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.study_sessions enable row level security;

drop policy if exists "Users manage their own study sessions" on public.study_sessions;
create policy "Users manage their own study sessions"
on public.study_sessions for all
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

create index if not exists idx_study_sessions_plan_starts on public.study_sessions(plan_id, starts_at asc);
create index if not exists idx_study_sessions_user_id on public.study_sessions(user_id, starts_at asc);

-- ── 2. SQL Analytics Views (security_invoker respects RLS) ────────────────────
create or replace view public.topic_performance
with (security_invoker = on)
as
select
  qa.user_id,
  s.id as subject_id,
  coalesce(s.title, 'General') as subject_title,
  t.id as topic_id,
  coalesce(t.title, 'General') as topic_title,
  count(aa.question_id)::integer as attempts_count,
  count(aa.question_id) filter (where aa.is_correct = true)::integer as correct_count,
  case
    when count(aa.question_id) filter (where aa.is_correct is not null) > 0 then
      round(
        (
          count(aa.question_id) filter (where aa.is_correct = true)::numeric
          / count(aa.question_id) filter (where aa.is_correct is not null)::numeric
        ) * 100
      )::integer
    else 0
  end as accuracy_pct,
  max(qa.received_at) as last_practiced_at
from public.attempt_answers aa
join public.quiz_attempts qa on qa.id = aa.attempt_id
join public.questions q on q.id = aa.question_id
left join public.topics t on t.id = q.topic_id
left join public.subjects s on s.id = t.subject_id
where aa.is_correct is not null
group by qa.user_id, s.id, s.title, t.id, t.title;

create or replace view public.daily_activity
with (security_invoker = on)
as
select
  qa.user_id,
  (timezone('Africa/Lagos', coalesce(qa.submitted_at, qa.time, qa.created_at)))::date as activity_day,
  count(qa.id)::integer as attempts_count,
  coalesce(sum(coalesce(qa.total_questions, qa.total)), 0)::integer as questions_answered,
  coalesce(round(avg(qa.percentage))::integer, 0) as avg_percentage
from public.quiz_attempts qa
group by qa.user_id, (timezone('Africa/Lagos', coalesce(qa.submitted_at, qa.time, qa.created_at)))::date;
