create table if not exists public.poker_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_type text not null check (entry_type in ('session', 'legacy_adjustment')),
  session_date date,
  venue text,
  amount_cents integer not null,
  migration_key text,
  created_at timestamptz not null default now(),
  unique (user_id, migration_key)
);

create index if not exists poker_entries_user_date_idx on public.poker_entries (user_id, session_date desc);

alter table public.poker_entries enable row level security;

create policy "users read their poker entries" on public.poker_entries for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "users insert their poker entries" on public.poker_entries for insert to authenticated
  with check ((select auth.uid()) = user_id);

grant select, insert on table public.poker_entries to authenticated;
