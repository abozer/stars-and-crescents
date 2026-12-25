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

-- Limits, so no account can fill the database: well-formed puzzle ids, small records,
-- and at most 20,000 puzzles per player (years of daily play).
alter table public.puzzle_records drop constraint if exists puzzle_id_format;
alter table public.puzzle_records add constraint puzzle_id_format
  check (puzzle_id ~ '^(6|8|10)-[a-z]{2,10}-[1-9][0-9]{0,6}$');
alter table public.puzzle_records drop constraint if exists data_small;
alter table public.puzzle_records add constraint data_small
  check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 2048);

create or replace function public.puzzle_records_cap() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.puzzle_records where user_id = new.user_id and puzzle_id = new.puzzle_id)
     and (select count(*) from public.puzzle_records where user_id = new.user_id) >= 20000 then
    raise exception 'Too many saved puzzles' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists puzzle_records_cap on public.puzzle_records;
create trigger puzzle_records_cap before insert on public.puzzle_records
  for each row execute function public.puzzle_records_cap();

-- Signed-out visitors get no access at all (the policies above already say so; this makes it explicit).
revoke all on public.puzzle_records from anon;
revoke execute on function public.puzzle_records_cap() from anon, authenticated, public;

-- Let signed-in players use the table through the API, and refresh the API's table list.
grant select, insert, update, delete on public.puzzle_records to authenticated;
notify pgrst, 'reload schema';
