-- Three more games: Business Quiz, Logo Guess and Grid Swap.
-- Rules and points match packages/game-engine/src/games (checked by apps/mobile/test).

-- ================================================================ puzzle checks
-- Four or six different options that include the answer.
create or replace function public.options_ok(p_payload jsonb, p_count int)
returns boolean
language sql
immutable
set search_path = public
as $$
  select case when jsonb_typeof(p_payload -> 'options') is distinct from 'array' then false else
    jsonb_array_length(p_payload -> 'options') = p_count
    and (select count(distinct lower(trim(o))) from jsonb_array_elements_text(p_payload -> 'options') o where trim(o) <> '') = p_count
    and coalesce((p_payload -> 'options') ? (p_payload ->> 'answer'), false) end;
$$;

-- The finished 5x5 grid for six words (three across, three down), or null if
-- they don't cross. Holes are dots. Cells are numbered 1 to 25 by row.
create or replace function public.weave_grid(p_words text[])
returns text[]
language plpgsql
immutable
set search_path = public
as $$
declare
  cells text[] := array_fill('.'::text, array[25]);
  cell int;
  letter text;
begin
  if coalesce(cardinality(p_words), 0) <> 6 or exists (select 1 from unnest(p_words) w where w is null or w !~ '^[A-Z]{5}$')
     or (select count(distinct w) from unnest(p_words) w) <> 6 then return null; end if;
  for w in 0 .. 5 loop
    for i in 0 .. 4 loop
      cell := 1 + case when w < 3 then w * 10 + i else (w - 3) * 2 + i * 5 end;
      letter := substr(p_words[w + 1], i + 1, 1);
      if cells[cell] not in ('.', letter) then return null; end if;
      cells[cell] := letter;
    end loop;
  end loop;
  return cells;
end;
$$;

create or replace function public.payload_words(p_payload jsonb)
returns text[]
language sql
immutable
set search_path = public
as $$
  select case when jsonb_typeof(p_payload -> 'words') = 'array'
    then (select array_agg(w order by n) from jsonb_array_elements_text(p_payload -> 'words') with ordinality t(w, n)) end;
$$;

-- What is wrong with a puzzle of any game, or null if it is fine.
create or replace function public.puzzle_problem(p_game text, p_payload jsonb, p_fact text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  grid text[];
begin
  if p_game = 'bizword' then return public.bizword_problem(p_payload, p_fact); end if;
  if coalesce(trim(p_fact), '') = '' then return 'Add a fact'; end if;
  if p_game = 'quiz' then
    if coalesce(trim(p_payload ->> 'question'), '') = '' then return 'Add a question'; end if;
    if not public.options_ok(p_payload, 4) then return 'Add four different options, including the answer'; end if;
  elsif p_game = 'logos' then
    if not public.options_ok(p_payload, 6) then return 'Add six different companies, including the answer'; end if;
    if jsonb_typeof(p_payload -> 'colors') is distinct from 'array' or jsonb_array_length(p_payload -> 'colors') not between 2 and 4
       or exists (select 1 from jsonb_array_elements_text(p_payload -> 'colors') c where c is null or c !~ '^#[0-9A-Fa-f]{6}$') then
      return 'Add 2 to 4 colours like #1A2B3C';
    end if;
    if jsonb_typeof(p_payload -> 'clues') is distinct from 'array' or jsonb_array_length(p_payload -> 'clues') <> 3
       or exists (select 1 from jsonb_array_elements_text(p_payload -> 'clues') c where coalesce(trim(c), '') = '') then
      return 'Add exactly three clues';
    end if;
    if exists (select 1 from jsonb_array_elements_text(p_payload -> 'clues') c
               where position(lower(p_payload ->> 'answer') in lower(c)) > 0) then
      return 'A clue gives away the answer';
    end if;
  elsif p_game = 'gridswap' then
    grid := public.weave_grid(public.payload_words(p_payload));
    if grid is null then return 'The six words must be different, five letters each, and cross correctly'; end if;
    if coalesce(p_payload ->> 'start', '') !~ '^.{6}\..\..{7}\..\..{6}$' or p_payload ->> 'start' = array_to_string(grid, '')
       or (select array_agg(c order by c) from unnest(string_to_array(p_payload ->> 'start', null)) c)
          is distinct from (select array_agg(c order by c) from unnest(grid) c) then
      return 'The mixed-up grid must use the same letters in a different order';
    end if;
  else
    return 'Unknown game';
  end if;
  return null;
end;
$$;

create or replace function public.check_puzzle()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  problem text := public.puzzle_problem(new.game_type, new.payload, new.fact);
begin
  if problem is not null then
    raise exception '%', problem using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- What makes two puzzles of one game the same puzzle.
create or replace function public.puzzle_key(p_game text, p_payload jsonb)
returns text
language sql
immutable
set search_path = public
as $$
  select case p_game
    when 'quiz' then lower(trim(p_payload ->> 'question'))
    when 'gridswap' then p_payload ->> 'words'
    else lower(p_payload ->> 'answer') end;
$$;
create unique index puzzles_key_idx on public.puzzles (game_type, public.puzzle_key(game_type, payload));
drop index public.puzzles_bizword_answer_idx;
create unique index puzzle_candidates_pending_key_idx on public.puzzle_candidates (game_type, public.puzzle_key(game_type, payload))
  where status = 'pending';
drop index public.puzzle_candidates_pending_answer_idx;

-- ================================================================ scoring
create or replace function public.score_quiz(p_puzzle public.puzzles, p_moves text[], p_hints int, p_ms bigint)
returns table (won boolean, points int)
language plpgsql
immutable
set search_path = public
as $$
begin
  if coalesce(cardinality(p_moves), 0) <> 1 or p_moves[1] is null or not (p_puzzle.payload -> 'options') ? p_moves[1] or p_hints > 1 then
    raise exception 'This is not a valid round';
  end if;
  won := p_moves[1] = p_puzzle.payload ->> 'answer';
  points := case when won then greatest(0,
    (20 * case p_puzzle.difficulty when 'easy' then 1 when 'medium' then 1.5 else 2 end)::int
    + case when p_ms < 10000 then 10 when p_ms < 20000 then 5 else 0 end - 10 * p_hints) else 0 end;
  return next;
end;
$$;

create or replace function public.score_logos(p_puzzle public.puzzles, p_moves text[], p_hints int, p_ms bigint)
returns table (won boolean, points int)
language plpgsql
immutable
set search_path = public
as $$
declare
  n int := coalesce(cardinality(p_moves), 0);
  answer text := p_puzzle.payload ->> 'answer';
begin
  if n not between 1 and 3 or p_hints > 2
     or exists (select 1 from unnest(p_moves) m where m is null or not (p_puzzle.payload -> 'options') ? m)
     or (select count(distinct m) from unnest(p_moves) m) <> n
     or answer = any (p_moves[1:n - 1])
  then raise exception 'This is not a valid round'; end if;
  won := p_moves[n] = answer;
  if not won and n < 3 then raise exception 'This round is not finished'; end if;
  points := case when won then greatest(0,
    (10 * (4 - n) * case p_puzzle.difficulty when 'easy' then 1 when 'medium' then 1.5 else 2 end)::int
    + case when p_ms < 15000 then 10 when p_ms < 30000 then 5 else 0 end - 5 * p_hints) else 0 end;
  return next;
end;
$$;

-- Replays the swaps. Each is "a-b", two cells numbered 0 to 24.
create or replace function public.score_gridswap(p_puzzle public.puzzles, p_moves text[], p_hints int, p_ms bigint)
returns table (won boolean, points int)
language plpgsql
immutable
set search_path = public
as $$
declare
  n int := coalesce(cardinality(p_moves), 0);
  solution text[] := public.weave_grid(public.payload_words(p_puzzle.payload));
  cells text[] := string_to_array(p_puzzle.payload ->> 'start', null);
  move text;
  a int;
  b int;
  held text;
begin
  if n not between 1 and 15 or p_hints > 3 then raise exception 'This is not a valid round'; end if;
  won := false;
  foreach move in array p_moves loop
    if won or move is null or move !~ '^\d{1,2}-\d{1,2}$' then raise exception 'This is not a valid round'; end if;
    a := split_part(move, '-', 1)::int + 1;
    b := split_part(move, '-', 2)::int + 1;
    -- Holes never differ from the solution, so this rules them out too.
    if a = b or a > 25 or b > 25 or cells[a] = solution[a] or cells[b] = solution[b] then
      raise exception 'This is not a valid round';
    end if;
    held := cells[a];
    cells[a] := cells[b];
    cells[b] := held;
    won := cells = solution;
  end loop;
  if not won and n < 15 then raise exception 'This round is not finished'; end if;
  points := case when won then greatest(0,
    (10 * (1 + least(5, 15 - n)) * case p_puzzle.difficulty when 'easy' then 1 when 'medium' then 1.5 else 2 end)::int
    + case when p_ms < 120000 then 10 when p_ms < 300000 then 5 else 0 end - 5 * p_hints) else 0 end;
  return next;
end;
$$;

create or replace function public.score_round(p_puzzle public.puzzles, p_moves text[], p_hints int, p_ms bigint)
returns table (won boolean, points int)
language plpgsql
immutable
set search_path = public
as $$
begin
  case p_puzzle.game_type
    when 'bizword' then return query select * from public.score_bizword(p_puzzle, p_moves, p_hints, p_ms);
    when 'quiz' then return query select * from public.score_quiz(p_puzzle, p_moves, p_hints, p_ms);
    when 'logos' then return query select * from public.score_logos(p_puzzle, p_moves, p_hints, p_ms);
    when 'gridswap' then return query select * from public.score_gridswap(p_puzzle, p_moves, p_hints, p_ms);
    else raise exception 'Unknown game';
  end case;
end;
$$;

-- ================================================================ existing functions, now for every game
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

  select * into s from public.score_round(puzzle, p_guesses, p_hints_used, p_duration_ms);
  insert into public.game_results (user_id, game_type, puzzle_id, mode, day_key, won, guesses, hints_used, points, duration_ms)
  values (me, puzzle.game_type, puzzle.id, p_mode, case when p_mode = 'daily' then p_day end,
          s.won, cardinality(p_guesses), p_hints_used, s.points, least(p_duration_ms, 2147483647)::int)
  returning * into saved;
  return saved;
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
  select * into s from public.score_round(puzzle, p_guesses, p_hints_used, ms);
  update public.match_players
  set points = s.points, won = s.won, guesses = p_guesses, hints_used = p_hints_used,
      duration_ms = least(ms, 2147483647)::int, finished_at = now()
  where match_id = p_match and user_id = auth.uid();
  perform public.settle_match(p_match);
  return public.match_view(p_match);
end;
$$;

-- Word length only narrows BizWord.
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
      and (step >= 3 or p_length is null or p_game <> 'bizword' or length(p.payload ->> 'answer') = p_length)
      and (step >= 4 or p_category is null or p.category = p_category)
    order by exists (select 1 from public.game_results r where r.user_id = p_user and r.puzzle_id = p.id), random()
    limit 1;
    if picked is not null then return picked; end if;
  end loop;
  raise exception 'No puzzles for this region yet';
end;
$$;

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
  g text;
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
      foreach g in array array['bizword', 'quiz', 'logos', 'gridswap'] loop
        perform public.fill_daily(s, d, g);
      end loop;
    end loop;
  end loop;
  select count(*) into after_count from public.daily_puzzles;
  return after_count - before_count;
end;
$$;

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
    if exists (select 1 from public.puzzles
               where game_type = c.game_type and public.puzzle_key(game_type, payload) = public.puzzle_key(c.game_type, c.payload)) then
      raise exception '% is already a live puzzle', coalesce(c.payload ->> 'question', c.payload ->> 'answer');
    end if;
    new_id := case c.game_type when 'bizword' then 'bw' when 'quiz' then 'qz' when 'logos' then 'lg' else 'gs' end || '-' || lower(c.regions[1]) || '-' || left(c.id::text, 8);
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

-- ================================================================ grants
revoke execute on function
  public.options_ok(jsonb, int), public.weave_grid(text[]), public.payload_words(jsonb),
  public.puzzle_problem(text, jsonb, text), public.puzzle_key(text, jsonb),
  public.score_quiz(public.puzzles, text[], int, bigint), public.score_logos(public.puzzles, text[], int, bigint),
  public.score_gridswap(public.puzzles, text[], int, bigint), public.score_round(public.puzzles, text[], int, bigint)
from public, anon, authenticated;
-- Used by the check and the unique key on puzzles and drafts, which run as the person saving.
grant execute on function
  public.options_ok(jsonb, int), public.weave_grid(text[]), public.payload_words(jsonb),
  public.puzzle_problem(text, jsonb, text), public.puzzle_key(text, jsonb)
to authenticated, service_role;
grant execute on function public.bizword_problem(jsonb, text) to service_role;
