-- Stars & Crescents: remove saved puzzles that were opened but not really played
-- (never solved, no hints, under 2 seconds on the clock, and no pieces placed).
-- Run once in the Supabase SQL editor. The game already ignores such puzzles and no longer
-- uploads them; this clears the ones stored earlier.

-- 1. Preview: run this part on its own first. It lists what would be removed, per player.
with recs as (
  select r.user_id, r.puzzle_id, r.data,
         split_part(r.puzzle_id, '-', 1)::int as size
  from public.puzzle_records r
), unplayed as (
  select recs.* from recs
  where coalesce(data->>'won', 'false') <> 'true'
    and data->>'first' is null
    and case when jsonb_typeof(data->'hints')   = 'number' then (data->>'hints')::numeric   else 0 end = 0
    and case when jsonb_typeof(data->'elapsed') = 'number' then (data->>'elapsed')::numeric else 0 end < 2
    -- no pieces placed: the grid holds no more filled cells than the puzzle has clues
    and (data->>'grid' is null or
         length(replace(data->>'grid', '.', '')) <=
         (select count(*) from generate_series(0, size * size - 1) k
          where ((strpos('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
                         substr(data->>'code', 2 + k / 3, 1)) - 1) / power(3, k % 3)::int) % 3 <> 0))
)
select u.email, p.puzzle_id, p.data->'elapsed' as seconds
from unplayed p join auth.users u on u.id = p.user_id
order by u.email, p.puzzle_id;

-- 2. Remove them: once the preview looks right, run this part on its own.
with recs as (
  select r.user_id, r.puzzle_id, r.data,
         split_part(r.puzzle_id, '-', 1)::int as size
  from public.puzzle_records r
), unplayed as (
  select recs.* from recs
  where coalesce(data->>'won', 'false') <> 'true'
    and data->>'first' is null
    and case when jsonb_typeof(data->'hints')   = 'number' then (data->>'hints')::numeric   else 0 end = 0
    and case when jsonb_typeof(data->'elapsed') = 'number' then (data->>'elapsed')::numeric else 0 end < 2
    and (data->>'grid' is null or
         length(replace(data->>'grid', '.', '')) <=
         (select count(*) from generate_series(0, size * size - 1) k
          where ((strpos('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
                         substr(data->>'code', 2 + k / 3, 1)) - 1) / power(3, k % 3)::int) % 3 <> 0))
)
delete from public.puzzle_records r
using unplayed p
where r.user_id = p.user_id and r.puzzle_id = p.puzzle_id;
