-- PassAm SQL Verification Script: RLS Isolation & Idempotent Quiz Submission
-- Run against a local Supabase Postgres instance after `supabase db reset`:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_idempotency.sql

begin;

-- 1. Create two test auth users
insert into auth.users (id, email, raw_user_meta_data)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'student1@passam.test', '{"name":"Student One"}'::jsonb),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'student2@passam.test', '{"name":"Student Two"}'::jsonb)
on conflict (id) do nothing;

-- 2. Verify exam-mode question_keys are hidden from students under RLS
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);

do $$
declare
  v_exam_keys integer;
  v_practice_keys integer;
  v_client_attempt uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  v_res1 jsonb;
  v_res2 jsonb;
  v_row_count integer;
begin
  -- Seeded exam quiz 40000000-0000-4000-8000-000000000002 must expose 0 keys to students
  select count(*) into v_exam_keys
  from public.question_keys qk
  join public.questions qs on qs.id = qk.question_id
  where qs.quiz_id = '40000000-0000-4000-8000-000000000002';

  if v_exam_keys <> 0 then
    raise exception 'RLS failure: exam-mode answer keys leaked to student (% rows)', v_exam_keys;
  end if;

  -- Seeded practice quiz 40000000-0000-4000-8000-000000000001 must expose keys to students
  select count(*) into v_practice_keys
  from public.question_keys qk
  join public.questions qs on qs.id = qk.question_id
  where qs.quiz_id = '40000000-0000-4000-8000-000000000001';

  if v_practice_keys = 0 then
    raise exception 'RLS failure: practice-mode keys not readable by student';
  end if;

  -- 3. Verify idempotent submit_quiz_attempt RPC yields exactly one row on duplicate retry
  v_res1 := public.submit_quiz_attempt(
    v_client_attempt,
    '40000000-0000-4000-8000-000000000002',
    now() - interval '5 minutes',
    now(),
    '[{"question_id":"50000000-0000-4000-8000-000000000005","selected_option":1,"time_spent_ms":5000}]'::jsonb
  );

  if coalesce((v_res1->>'duplicate')::boolean, true) <> false then
    raise exception 'Expected first submission duplicate=false, got %', v_res1;
  end if;

  v_res2 := public.submit_quiz_attempt(
    v_client_attempt,
    '40000000-0000-4000-8000-000000000002',
    now() - interval '5 minutes',
    now(),
    '[{"question_id":"50000000-0000-4000-8000-000000000005","selected_option":0,"time_spent_ms":5000}]'::jsonb
  );

  if coalesce((v_res2->>'duplicate')::boolean, false) <> true then
    raise exception 'Expected retry submission duplicate=true, got %', v_res2;
  end if;

  if (v_res2->>'attempt_id') <> (v_res1->>'attempt_id')
     or (v_res2->>'score')::integer <> (v_res1->>'score')::integer
     or (v_res2->>'percentage')::integer <> (v_res1->>'percentage')::integer then
    raise exception 'Expected retry submission to return original stored score (%), got (%)', v_res1, v_res2;
  end if;

  select count(*) into v_row_count
  from public.quiz_attempts
  where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'
    and client_attempt_id = v_client_attempt;

  if v_row_count <> 1 then
    raise exception 'Idempotency failure: expected 1 row, found %', v_row_count;
  end if;
end $$;

-- 4. Verify Student Two cannot read Student One's attempt
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000002', true);

do $$
declare
  v_leaked integer;
begin
  select count(*) into v_leaked
  from public.quiz_attempts
  where client_attempt_id = 'bbbbbbbb-0000-4000-8000-000000000001';

  if v_leaked <> 0 then
    raise exception 'RLS failure: Student Two could read Student One attempt';
  end if;
end $$;

rollback;
