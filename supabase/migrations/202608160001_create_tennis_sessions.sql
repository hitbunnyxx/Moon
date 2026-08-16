create table if not exists public.tennis_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_date date not null,
  duration_minutes integer not null check (duration_minutes between 1 and 1440),
  created_at timestamptz not null default now()
);

create index if not exists tennis_sessions_user_date_idx
  on public.tennis_sessions (user_id, session_date);

alter table public.tennis_sessions enable row level security;

drop policy if exists "users read their tennis sessions"
  on public.tennis_sessions;

create policy "users read their tennis sessions"
  on public.tennis_sessions for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "users insert their tennis sessions"
  on public.tennis_sessions;

create policy "users insert their tennis sessions"
  on public.tennis_sessions for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

grant select, insert on table public.tennis_sessions to authenticated;
