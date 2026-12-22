-- Round 1 changes: more hints per puzzle, and leaderboards for a set of
-- countries (country, continent, business region or world).

alter table public.game_results drop constraint game_results_hints_used_check;
alter table public.game_results add constraint game_results_hints_used_check check (hints_used between 0 and 30);

drop function public.get_leaderboard(text, int, timestamptz);

-- p_regions: home countries to include, or null for the whole world.
create or replace function public.get_leaderboard(p_regions text[] default null, p_limit int default 50, p_since timestamptz default null)
returns table (user_id uuid, username text, region text, points bigint)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.username::text, p.region, coalesce(sum(r.points), 0) as points
  from public.profiles p
  left join public.game_results r
    on r.user_id = p.id and (p_since is null or r.created_at >= p_since)
  where p_regions is null or p.region = any (p_regions)
  group by p.id
  order by points desc, p.username
  limit least(greatest(p_limit, 1), 200);
$$;

grant execute on function public.get_leaderboard(text[], int, timestamptz) to anon, authenticated;

-- Topic a player can pick (Companies, Markets & money, Business ideas, Business basics).
alter table public.puzzles
  add column category text not null default 'basics'
  check (category in ('companies', 'markets', 'ideas', 'basics'));
create index puzzles_category_idx on public.puzzles (game_type, category) where active;
