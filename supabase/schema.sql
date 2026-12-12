-- Stars & Crescents: online accounts, progress and leaderboards.
-- Paste this whole file into Supabase → SQL Editor → New query, and press Run.
-- It is safe to run again: it only creates what is missing and replaces rules and functions.
--
-- Who can see what (enforced by the database itself, not by the game):
--   profiles  nickname per player            everyone can read; only you can create/change yours
--   progress  your saved puzzles and times   only you can read or change it
--   scores    your best time per puzzle      everyone can read (leaderboards); only you can add yours
-- Your email address stays in Supabase's own sign-in system and is never shown to other players.

-- ---------- nicknames ----------
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  nickname   text not null check (nickname ~ '^[A-Za-z0-9_.-]([A-Za-z0-9_. -]{1,18})[A-Za-z0-9_.-]$'),
  created_at timestamptz not null default now()
);
-- "Moon" and "moon" count as the same nickname.
create unique index if not exists profiles_nickname_unique on public.profiles (lower(nickname));

-- ---------- saved progress (one row per puzzle you have opened) ----------
create table if not exists public.progress (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         text not null check (id ~ '^[0-9]{1,2}-[a-z]{1,12}-[0-9]{1,9}$'),
  data       jsonb not null check (pg_column_size(data) < 4000),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- ---------- scores (one row per player per puzzle) ----------
-- A puzzle is identified by its code (the puzzle itself), so scores always compare the same puzzle.
create table if not exists public.scores (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  code       text not null check (code ~ '^[A-Za-z0-9_-]{10,80}$'),
  size       smallint not null check (size in (6, 8, 10)),
  level      text not null check (level in ('beginner','easy','medium','hard','veryhard','expert','ultra')),
  num        integer not null check (num between 1 and 999999999),
  best_time  integer not null check (best_time between 2 and 360000),   -- seconds, hints allowed
  best_hints integer not null check (best_hints between 0 and 999),     -- hints used in that solve
  clean_time integer check (clean_time between 2 and 360000),           -- best time with no hints
  updated_at timestamptz not null default now(),
  primary key (code, user_id)
);
create index if not exists scores_by_puzzle_clean on public.scores (code, clean_time);
create index if not exists scores_by_puzzle_best on public.scores (code, best_time);

-- A score can only get better: an update never replaces a faster time with a slower one.
create or replace function public.keep_best_score() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.user_id := old.user_id;
  new.code := old.code;
  if new.best_time > old.best_time or (new.best_time = old.best_time and new.best_hints > old.best_hints) then
    new.best_time := old.best_time;
    new.best_hints := old.best_hints;
  end if;
  new.clean_time := least(old.clean_time, new.clean_time);   -- least() ignores a missing value
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists keep_best_score on public.scores;
create trigger keep_best_score before update on public.scores
  for each row execute function public.keep_best_score();

-- ---------- access rules ----------
alter table public.profiles enable row level security;
alter table public.progress enable row level security;
alter table public.scores   enable row level security;

drop policy if exists "nicknames are public" on public.profiles;
drop policy if exists "create own profile"   on public.profiles;
drop policy if exists "change own profile"   on public.profiles;
create policy "nicknames are public" on public.profiles for select using (true);
create policy "create own profile"   on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "change own profile"   on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "own progress only" on public.progress;
create policy "own progress only" on public.progress for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "scores are public" on public.scores;
drop policy if exists "add own score"     on public.scores;
drop policy if exists "improve own score" on public.scores;
create policy "scores are public" on public.scores for select using (true);
create policy "add own score"     on public.scores for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "improve own score" on public.scores for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.profiles, public.progress, public.scores from anon, authenticated;
grant select on public.profiles, public.scores to anon, authenticated;
grant insert, update (nickname) on public.profiles to authenticated;
grant select, insert, update, delete on public.progress to authenticated;
grant insert, update on public.scores to authenticated;

-- ---------- delete my account ----------
-- Removes the sign-in and, through the links above, the nickname, progress and scores.
create or replace function public.delete_my_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
