-- Stars & Crescents: saves for signed-in players.
-- Run in the Supabase SQL editor. Safe to run again.

-- One row per puzzle per player: progress, times, hints.
create table if not exists public.puzzle_records (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  puzzle_id  text not null,              -- e.g. '8-hard-17'
  data       jsonb not null,             -- the record the game keeps for the puzzle
  updated_at timestamptz not null default now(),
  primary key (user_id, puzzle_id)
);

-- Each player can only see and change their own rows.
alter table public.puzzle_records enable row level security;

drop policy if exists "read own"   on public.puzzle_records;
drop policy if exists "insert own" on public.puzzle_records;
drop policy if exists "update own" on public.puzzle_records;
drop policy if exists "delete own" on public.puzzle_records;
create policy "read own"   on public.puzzle_records for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "insert own" on public.puzzle_records for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "update own" on public.puzzle_records for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own" on public.puzzle_records for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Let signed-in players use the table through the API, and refresh the API's table list.
grant select, insert, update, delete on public.puzzle_records to authenticated;
notify pgrst, 'reload schema';
