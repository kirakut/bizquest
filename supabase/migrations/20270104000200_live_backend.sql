-- Live backend: server-scored results, online duels, scheduled daily puzzles,
-- a review queue for new content, and admins.
--
-- Principles
-- * Players never write scores. They send their guesses; the database works out
--   the points with the same rules as packages/game-engine (bizword.ts).
-- * Nothing new reaches players until an admin approves it: drafts live in their
--   own table that players can't read.
-- * Every table and function a client may use is granted explicitly. New Supabase
--   projects no longer expose tables automatically (changelog 45329).

-- ================================================================ admins
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.admins is
  'People who can use the admin page. Add rows from the Supabase SQL editor only (see docs/BACKEND.md).';

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ================================================================ scopes
-- Mirrors packages/game-engine/src/geography/scope.ts (checked by the backend tests).
create table public.scopes (
  key text primary key,
  countries text[] not null check (cardinality(countries) > 0),
  sort smallint not null
);
insert into public.scopes (key, countries, sort) values
  ('country:IN', array['IN'], 1),
  ('country:AU', array['AU'], 2),
  ('country:US', array['US'], 3),
  ('country:GB', array['GB'], 4),
  ('continent:ASIA', array['IN'], 5),
  ('continent:OCEANIA', array['AU'], 6),
  ('continent:NORTH_AMERICA', array['US'], 7),
  ('continent:EUROPE', array['GB'], 8),
  ('bizregion:APAC', array['IN', 'AU'], 9),
  ('bizregion:AMERICAS', array['US'], 10),
  ('bizregion:EMEA', array['GB'], 11),
  ('world', array['IN', 'AU', 'US', 'GB'], 12);

-- ================================================================ puzzle checks
-- What is wrong with a BizWord puzzle, or null if it is fine.
-- Same rules as bizWord.validatePuzzle in the game engine.
create or replace function public.bizword_problem(p_payload jsonb, p_fact text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when coalesce(p_payload ->> 'answer', '') !~ '^[A-Z]{5,8}$' then 'The answer must be 5 to 8 letters, A to Z in capitals'
    when jsonb_typeof(p_payload -> 'hints') is distinct from 'array' or jsonb_array_length(p_payload -> 'hints') < 1 then 'Add at least one hint'
    when exists (
      select 1 from jsonb_array_elements_text(p_payload -> 'hints') h
      where position(p_payload ->> 'answer' in upper(h)) > 0
    ) then 'A hint gives away the answer'
    when coalesce(trim(p_fact), '') = '' then 'Add a fact'
  end;
$$;

create or replace function public.check_puzzle()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  problem text;
begin
  if new.game_type = 'bizword' then
    problem := public.bizword_problem(new.payload, new.fact);
    if problem is not null then
      raise exception '%', problem using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger puzzles_check before insert or update on public.puzzles
  for each row execute function public.check_puzzle();

create unique index puzzles_bizword_answer_idx on public.puzzles ((payload ->> 'answer')) where game_type = 'bizword';
alter table public.puzzles add column source_url text;

-- ================================================================ daily puzzles, scheduled ahead
create table public.daily_puzzles (
  day date not null,
  scope text not null references public.scopes (key),
  game_type text not null default 'bizword',
  puzzle_id text not null references public.puzzles (id),
  primary key (day, scope, game_type)
);
create index daily_puzzles_puzzle_idx on public.daily_puzzles (puzzle_id, scope, day);

-- Fills one day for one scope if it is empty. Picks the puzzle that has gone
-- longest without being a daily there, so nothing repeats until all are used.
create or replace function public.fill_daily(p_scope text, p_day date, p_game text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.daily_puzzles (day, scope, game_type, puzzle_id)
  select p_day, s.key, p_game, p.id
  from public.scopes s
  join public.puzzles p
    on p.active and p.game_type = p_game and (p.regions @> array['GLOBAL'] or p.regions && s.countries)
  left join lateral (
    select max(d.day) as last_day from public.daily_puzzles d
    where d.scope = s.key and d.game_type = p_game and d.puzzle_id = p.id
  ) used on true
  where s.key = p_scope
    and not exists (select 1 from public.daily_puzzles d where d.day = p_day and d.scope = p_scope and d.game_type = p_game)
  order by used.last_day nulls first, md5(p.id || p_day || s.key)
  limit 1
  on conflict do nothing;
$$;

-- Schedules the next p_days for every scope. Called by the weekly job and the
-- admin page. Returns how many days were filled.
create or replace function public.schedule_dailies(p_days int default 28)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  before_count bigint;
  after_count bigint;
  d date;
  s text;
begin
  -- The scheduled job uses the secret key and has no user id.
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  if p_days not between 1 and 90 then raise exception 'Choose 1 to 90 days'; end if;
  select count(*) into before_count from public.daily_puzzles;
  for i in 0 .. p_days - 1 loop
    d := (now() at time zone 'UTC')::date + i;
    for s in select key from public.scopes order by sort loop
      perform public.fill_daily(s, d, 'bizword');
    end loop;
  end loop;
  select count(*) into after_count from public.daily_puzzles;
  return after_count - before_count;
end;
$$;

-- The player's own calendar day (their home country's midnight).
create or replace function public.player_today()
returns date
language sql
stable
security definer
set search_path = public
as $$
  select (now() at time zone r.time_zone)::date
  from public.profiles p join public.regions r on r.code = p.region
  where p.id = auth.uid();
$$;

-- Today's puzzle for a region of interest. Schedules it on the spot if the
-- weekly job hasn't, so the game never stops. Future days are not revealed.
create or replace function public.get_daily(p_scope text, p_day date, p_game text default 'bizword')
returns public.puzzles
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := public.player_today();
  result public.puzzles;
begin
  if today is null then raise exception 'Please sign in'; end if;
  if p_day is null or p_day not between today - 1 and today then
    raise exception 'Check the date and time on your phone, then try again';
  end if;
  perform public.fill_daily(p_scope, p_day, p_game);
  select p.* into result
  from public.daily_puzzles d join public.puzzles p on p.id = d.puzzle_id
  where d.day = p_day and d.scope = p_scope and d.game_type = p_game;
  if result.id is null then raise exception 'No puzzle for this region yet'; end if;
  return result;
end;
$$;

-- Retiring a puzzle takes it off days nobody can have started yet.
create or replace function public.unschedule_retired()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.active and not new.active then
    delete from public.daily_puzzles
    where puzzle_id = new.id and day > (now() at time zone 'Pacific/Auckland')::date;
  end if;
  return new;
end;
$$;
create trigger puzzles_unschedule_retired after update of active on public.puzzles
  for each row execute function public.unschedule_retired();

-- ================================================================ scoring
-- Replays the guesses. Same rules as bizWord.score in the game engine;
-- apps/mobile/test checks both give the same points.
create or replace function public.score_bizword(p_puzzle public.puzzles, p_guesses text[], p_hints int, p_ms bigint)
returns table (won boolean, points int)
language plpgsql
immutable
set search_path = public
as $$
declare
  answer text := p_puzzle.payload ->> 'answer';
  max_guesses int := coalesce((p_puzzle.payload ->> 'maxGuesses')::int, 6);
  n int := coalesce(cardinality(p_guesses), 0);
  multiplier numeric := case p_puzzle.difficulty when 'easy' then 1 when 'medium' then 1.5 else 2 end;
  bonus int := case when p_ms < 60000 then 10 when p_ms < 180000 then 5 else 0 end;
begin
  if n < 1 or n > max_guesses
     or exists (select 1 from unnest(p_guesses) g where g is null or g !~ '^[A-Z]+$' or length(g) <> length(answer))
     or (select count(distinct g) from unnest(p_guesses) g) <> n
     or answer = any (p_guesses[1:n - 1])
  then raise exception 'These guesses are not a valid round'; end if;
  won := p_guesses[n] = answer;
  if not won and n < max_guesses then raise exception 'This round is not finished'; end if;
  points := case when won
    then greatest(0, round(10 * (max_guesses - n + 1) * multiplier)::int + bonus - 3 * p_hints)
    else 0 end;
  return next;
end;
$$;

-- Saves a finished round and returns it with the points the server worked out.
create or replace function public.submit_result(
  p_puzzle_id text, p_mode text, p_guesses text[], p_hints_used int, p_duration_ms bigint, p_day date default null)
returns public.game_results
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  today date := public.player_today();
  puzzle public.puzzles;
  s record;
  saved public.game_results;
begin
  if me is null or today is null then raise exception 'Please sign in'; end if;
  if p_mode is null or p_mode not in ('daily', 'practice', 'duel') then raise exception 'Unknown mode'; end if;
  if p_hints_used is null or p_hints_used not between 0 and 30 or p_duration_ms is null or p_duration_ms < 0 then
    raise exception 'These guesses are not a valid round';
  end if;
  select * into puzzle from public.puzzles where id = p_puzzle_id;
  if puzzle.id is null then raise exception 'Unknown puzzle'; end if;

  if p_mode = 'daily' then
    -- Yesterday is allowed so a round started before midnight still counts.
    if p_day is null or p_day not between today - 1 and today
       or not exists (select 1 from public.daily_puzzles where day = p_day and puzzle_id = p_puzzle_id) then
      raise exception 'That is not today''s puzzle';
    end if;
    if exists (select 1 from public.game_results
               where user_id = me and mode = 'daily' and day_key = p_day and game_type = puzzle.game_type) then
      raise exception 'Today''s puzzle is already played' using errcode = 'unique_violation';
    end if;
  end if;

  select * into s from public.score_bizword(puzzle, p_guesses, p_hints_used, p_duration_ms);
  insert into public.game_results (user_id, game_type, puzzle_id, mode, day_key, won, guesses, hints_used, points, duration_ms)
  values (me, puzzle.game_type, puzzle.id, p_mode, case when p_mode = 'daily' then p_day end,
          s.won, cardinality(p_guesses), p_hints_used, s.points, least(p_duration_ms, 2147483647)::int)
  returning * into saved;
  return saved;
end;
$$;

-- ================================================================ online duels
drop policy "players read their matches" on public.matches;
drop policy "create matches" on public.matches;
drop policy "players update their matches" on public.matches;
drop policy "players read seats" on public.match_players;
drop policy "join as yourself" on public.match_players;
drop policy "update own seat" on public.match_players;
drop function public.is_match_player(uuid);

alter table public.matches
  add column code text not null check (code ~ '^[A-HJKMNP-Z2-9]{6}$'),
  add column started_at timestamptz,
  add column finished_at timestamptz,
  add constraint matches_puzzle_fk foreign key (puzzle_id) references public.puzzles (id),
  drop constraint matches_created_by_fkey,
  add constraint matches_created_by_fkey foreign key (created_by) references public.profiles (id) on delete cascade,
  drop constraint matches_cancelled_by_fkey,
  add constraint matches_cancelled_by_fkey foreign key (cancelled_by) references public.profiles (id) on delete set null;
create unique index matches_waiting_code_idx on public.matches (code) where status = 'waiting';

alter table public.match_players
  add column guesses text[],
  add column hints_used smallint,
  add column duration_ms int,
  add column won boolean,
  add column forfeited boolean not null default false,
  add column finished_at timestamptz;

-- Same choice as practicePuzzle in the engine: match every filter if possible,
-- otherwise drop difficulty, sector, length, then category.
create or replace function public.pick_puzzle(
  p_game text, p_scope text, p_length int, p_difficulty text, p_category text, p_sector text, p_user uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  picked text;
begin
  for step in 0 .. 4 loop
    select p.id into picked
    from public.puzzles p join public.scopes s on s.key = p_scope
    where p.active and p.game_type = p_game
      and (p.regions @> array['GLOBAL'] or p.regions && s.countries)
      and (step >= 1 or p_difficulty is null or p.difficulty = p_difficulty)
      and (step >= 2 or p_sector is null or p.sector = p_sector)
      and (step >= 3 or p_length is null or length(p.payload ->> 'answer') = p_length)
      and (step >= 4 or p_category is null or p.category = p_category)
    order by exists (select 1 from public.game_results r where r.user_id = p_user and r.puzzle_id = p.id), random()
    limit 1;
    if picked is not null then return picked; end if;
  end loop;
  raise exception 'No puzzles for this region yet';
end;
$$;

-- What a player may see of a match. The puzzle appears only once it starts, and
-- other players' points only after your own turn, so nobody can peek.
create or replace function public.match_view(p_match uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', m.id, 'code', m.code, 'game_type', m.game_type, 'mode', m.mode, 'status', m.status,
    'host_id', m.created_by, 'started_at', m.started_at,
    'puzzle', (select to_jsonb(z) from public.puzzles z where z.id = m.puzzle_id and m.started_at is not null),
    'players', (
      select jsonb_agg(jsonb_build_object(
        'id', mp.user_id, 'name', p.username, 'seat', mp.seat, 'done', mp.finished_at is not null,
        'forfeited', mp.forfeited,
        'points', case when m.status = 'finished' or me.finished_at is not null then mp.points end
      ) order by mp.seat)
      from public.match_players mp join public.profiles p on p.id = mp.user_id
      where mp.match_id = m.id))
  from public.matches m
  join public.match_players me on me.match_id = m.id and me.user_id = auth.uid()
  where m.id = p_match;
$$;

-- Locks a match the caller is in.
create or replace function public.lock_my_match(p_match uuid)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  m public.matches;
begin
  select * into m from public.matches where id = p_match for update;
  if m.id is null or not exists (select 1 from public.match_players where match_id = p_match and user_id = auth.uid()) then
    raise exception 'You are not in this match';
  end if;
  return m;
end;
$$;

-- Ends the match once everyone is done, or 30 minutes after the start (players
-- who vanished forfeit). Scores reach the leaderboard here, all at once.
create or replace function public.settle_match(p_match uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  m public.matches;
begin
  select * into m from public.matches where id = p_match for update;
  if m.status <> 'in_progress' then return; end if;
  if m.started_at < now() - interval '30 minutes' then
    update public.match_players set points = 0, won = false, forfeited = true, finished_at = now()
    where match_id = p_match and finished_at is null;
  end if;
  if exists (select 1 from public.match_players where match_id = p_match and finished_at is null) then return; end if;
  update public.matches set status = 'finished', finished_at = now() where id = p_match;
  insert into public.game_results (user_id, game_type, puzzle_id, mode, won, guesses, hints_used, points, duration_ms)
  select mp.user_id, m.game_type, m.puzzle_id, 'online', mp.won, cardinality(mp.guesses), mp.hints_used, mp.points, mp.duration_ms
  from public.match_players mp where mp.match_id = p_match and not mp.forfeited;
end;
$$;

create or replace function public.create_match(
  p_mode text, p_scope text, p_length int default null, p_difficulty text default null,
  p_category text default null, p_sector text default null, p_game text default 'bizword')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  new_code text;
  new_id uuid;
begin
  if me is null then raise exception 'Please sign in'; end if;
  -- One open lobby per host.
  update public.matches set status = 'cancelled', cancelled_by = me where created_by = me and status = 'waiting';
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '') into new_code from generate_series(1, 6);
    begin
      insert into public.matches (game_type, puzzle_id, mode, created_by, code)
      values (p_game, public.pick_puzzle(p_game, p_scope, p_length, p_difficulty, p_category, p_sector, me), p_mode, me, new_code)
      returning id into new_id;
      exit;
    exception when unique_violation then null; -- code in use, try another
    end;
  end loop;
  insert into public.match_players (match_id, user_id, seat) values (new_id, me, 0);
  return public.match_view(new_id);
end;
$$;

create or replace function public.join_match(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  m public.matches;
  free_seat int;
begin
  if me is null then raise exception 'Please sign in'; end if;
  select * into m from public.matches
  where code = upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g')) and status = 'waiting' and created_at > now() - interval '24 hours'
  for update;
  if m.id is null then raise exception 'No open duel with that code'; end if;
  if not exists (select 1 from public.match_players where match_id = m.id and user_id = me) then
    select min(s) into free_seat from generate_series(0, 3) s
    where not exists (select 1 from public.match_players where match_id = m.id and seat = s);
    if free_seat is null then raise exception 'This duel is full'; end if;
    insert into public.match_players (match_id, user_id, seat) values (m.id, me, free_seat);
  end if;
  return public.match_view(m.id);
end;
$$;

create or replace function public.start_match(p_match uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  m public.matches := public.lock_my_match(p_match);
begin
  if m.created_by <> auth.uid() then raise exception 'Only the host can start'; end if;
  if m.status <> 'waiting' then raise exception 'This duel has already started or ended'; end if;
  if (select count(*) from public.match_players where match_id = p_match) < 2 then raise exception 'Wait for a friend to join first'; end if;
  update public.matches set status = 'in_progress', started_at = now() where id = p_match;
  return public.match_view(p_match);
end;
$$;

create or replace function public.get_match(p_match uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.match_view(p_match) is null then raise exception 'You are not in this match'; end if;
  -- Only an overdue match needs settling here; the rest is a plain read.
  if exists (select 1 from public.matches where id = p_match and status = 'in_progress' and started_at < now() - interval '30 minutes') then
    perform public.settle_match(p_match);
  end if;
  return public.match_view(p_match);
end;
$$;

create or replace function public.submit_match_result(p_match uuid, p_guesses text[], p_hints_used int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  m public.matches := public.lock_my_match(p_match);
  puzzle public.puzzles;
  ms bigint;
  s record;
begin
  if m.status <> 'in_progress' then raise exception 'This duel is over'; end if;
  if exists (select 1 from public.match_players where match_id = p_match and user_id = auth.uid() and finished_at is not null) then
    raise exception 'You have already played this duel';
  end if;
  if p_hints_used is null or p_hints_used not between 0 and 30 then raise exception 'These guesses are not a valid round'; end if;
  select * into puzzle from public.puzzles where id = m.puzzle_id;
  ms := extract(epoch from now() - m.started_at) * 1000; -- the server's clock, same for everyone
  select * into s from public.score_bizword(puzzle, p_guesses, p_hints_used, ms);
  update public.match_players
  set points = s.points, won = s.won, guesses = p_guesses, hints_used = p_hints_used,
      duration_ms = least(ms, 2147483647)::int, finished_at = now()
  where match_id = p_match and user_id = auth.uid();
  perform public.settle_match(p_match);
  return public.match_view(p_match);
end;
$$;

-- Leaving a lobby: the host closes it, a guest just drops out. Leaving once it
-- has started forfeits with 0 points and the others play on.
create or replace function public.leave_match(p_match uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  m public.matches := public.lock_my_match(p_match);
begin
  if m.status = 'waiting' then
    if m.created_by = me then
      update public.matches set status = 'cancelled', cancelled_by = me where id = p_match;
    else
      delete from public.match_players where match_id = p_match and user_id = me;
    end if;
  elsif m.status = 'in_progress' then
    update public.match_players set points = 0, won = false, forfeited = true, finished_at = now()
    where match_id = p_match and user_id = me and finished_at is null;
    perform public.settle_match(p_match);
  end if;
end;
$$;

-- ================================================================ content review queue
create table public.feed_runs (
  id uuid primary key default gen_random_uuid(),
  region text not null check (region ~ '^[A-Z]{2}$|^GLOBAL$'),
  source text not null, -- the model that drafted, or the file that was loaded
  drafted int not null default 0,
  dropped int not null default 0,
  report text, -- what the AI editor looked at and why it chose these, for admins
  error text,
  created_at timestamptz not null default now()
);

create table public.puzzle_candidates (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  game_type text not null default 'bizword',
  regions text[] not null check (cardinality(regions) > 0),
  category text not null check (category in ('companies', 'markets', 'ideas', 'basics')),
  sector text not null,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  fact text not null,
  payload jsonb not null,
  source_url text check (source_url ~ '^https?://'), -- where the reviewer can check the fact
  news_note text, -- the recent story behind this draft, if any; reviewers only
  feed_run_id uuid references public.feed_runs (id) on delete set null,
  puzzle_id text references public.puzzles (id),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index puzzle_candidates_status_idx on public.puzzle_candidates (status, created_at);
create unique index puzzle_candidates_pending_answer_idx on public.puzzle_candidates ((payload ->> 'answer'))
  where status = 'pending' and game_type = 'bizword';

-- The only way out of the queue. Approving copies the draft into the live puzzles.
create or replace function public.review_candidate(p_id uuid, p_approve boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.puzzle_candidates;
  new_id text;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = 'insufficient_privilege'; end if;
  select * into c from public.puzzle_candidates where id = p_id for update;
  if c.id is null then raise exception 'Not found'; end if;
  if c.status <> 'pending' then raise exception 'Already reviewed'; end if;
  if p_approve then
    if exists (select 1 from public.puzzles where game_type = c.game_type and payload ->> 'answer' = c.payload ->> 'answer') then
      raise exception '% is already a live puzzle', c.payload ->> 'answer';
    end if;
    new_id := 'bw-' || lower(c.regions[1]) || '-' || left(c.id::text, 8);
    insert into public.puzzles (id, game_type, regions, category, sector, difficulty, fact, payload, source_url)
    values (new_id, c.game_type, c.regions, c.category, c.sector, c.difficulty, c.fact, c.payload, c.source_url);
  end if;
  update public.puzzle_candidates
  set status = case when p_approve then 'approved' else 'rejected' end,
      puzzle_id = new_id, reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_id;
  return new_id;
end;
$$;

-- ================================================================ sign-up helper
-- Lets the sign-up form say "taken" instead of a generic database error.
create or replace function public.username_available(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.username_is_allowed(trim(p_name))
     and not exists (select 1 from public.profiles where username = trim(p_name)::citext);
$$;

-- ================================================================ row level security
alter table public.admins enable row level security;
alter table public.scopes enable row level security;
alter table public.daily_puzzles enable row level security;
alter table public.feed_runs enable row level security;
alter table public.puzzle_candidates enable row level security;

drop policy "insert own results" on public.game_results; -- submit_result only

create policy "scopes are public" on public.scopes for select using (true);
create policy "admins read all puzzles" on public.puzzles for select to authenticated using ((select public.is_admin()));
create policy "admins add puzzles" on public.puzzles for insert to authenticated with check ((select public.is_admin()));
create policy "admins edit puzzles" on public.puzzles for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admins manage dailies" on public.daily_puzzles for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admins read feed runs" on public.feed_runs for select to authenticated using ((select public.is_admin()));
create policy "admins read drafts" on public.puzzle_candidates for select to authenticated using ((select public.is_admin()));
create policy "admins edit pending drafts" on public.puzzle_candidates for update to authenticated
  using (status = 'pending' and (select public.is_admin())) with check (status = 'pending' and (select public.is_admin()));

-- ================================================================ grants
-- Start from nothing, then allow exactly what each role needs.
revoke all on all tables in schema public from anon, authenticated;

grant select on public.regions, public.scopes to anon, authenticated;
grant select on public.profiles, public.game_results, public.feed_runs to authenticated;
grant update (username, region, phone, updated_at) on public.profiles to authenticated;
grant select, insert, update on public.puzzles to authenticated;
grant select, insert, update, delete on public.daily_puzzles to authenticated;
grant select on public.puzzle_candidates to authenticated;
grant update (regions, category, sector, difficulty, fact, payload, source_url) on public.puzzle_candidates to authenticated;

-- The weekly feed job (secret key): reads content, adds drafts, schedules days.
grant select on public.puzzles, public.scopes, public.daily_puzzles to service_role;
grant select, insert on public.puzzle_candidates to service_role;
grant select, insert, update on public.feed_runs to service_role;

-- Functions are callable by everyone by default. Close them all, then open the API.
revoke execute on function
  public.is_admin(), public.bizword_problem(jsonb, text), public.fill_daily(text, date, text), public.schedule_dailies(int),
  public.player_today(), public.get_daily(text, date, text), public.score_bizword(public.puzzles, text[], int, bigint),
  public.submit_result(text, text, text[], int, bigint, date),
  public.pick_puzzle(text, text, int, text, text, text, uuid), public.match_view(uuid), public.lock_my_match(uuid),
  public.settle_match(uuid), public.create_match(text, text, int, text, text, text, text), public.join_match(text),
  public.start_match(uuid), public.get_match(uuid), public.submit_match_result(uuid, text[], int), public.leave_match(uuid),
  public.review_candidate(uuid, boolean), public.username_available(text), public.username_is_allowed(text),
  public.get_leaderboard(text[], int, timestamptz)
from public, anon, authenticated;

grant execute on function
  public.is_admin(), public.schedule_dailies(int), public.get_daily(text, date, text),
  public.submit_result(text, text, text[], int, bigint, date),
  public.create_match(text, text, int, text, text, text, text), public.join_match(text), public.start_match(uuid),
  public.get_match(uuid), public.submit_match_result(uuid, text[], int), public.leave_match(uuid),
  public.review_candidate(uuid, boolean), public.get_leaderboard(text[], int, timestamptz),
  public.username_is_allowed(text), -- used by the check on profiles.username
  public.bizword_problem(jsonb, text) -- used by the check on puzzles
to authenticated;
grant execute on function public.username_available(text) to anon, authenticated;
grant execute on function public.schedule_dailies(int) to service_role;
