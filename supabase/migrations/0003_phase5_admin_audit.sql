-- PassAm Phase 5 Migration: Admin CMS, Account Activation & Audit Logs

-- 1. Account active flag on profiles
alter table public.profiles
  add column if not exists is_active boolean not null default true;

-- 2. Full admin management policy on question_keys
drop policy if exists "Admins manage question keys" on public.question_keys;
create policy "Admins manage question keys"
on public.question_keys for all
using (public.is_admin())
with check (public.is_admin());

-- 3. Audit logs table (admin-only visibility & writes)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.audit_logs enable row level security;

drop policy if exists "Admins read audit logs" on public.audit_logs;
create policy "Admins read audit logs"
on public.audit_logs for select
using (public.is_admin());

drop policy if exists "Admins insert audit logs" on public.audit_logs;
create policy "Admins insert audit logs"
on public.audit_logs for insert
with check (public.is_admin());

create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);
