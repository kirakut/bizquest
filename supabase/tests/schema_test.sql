-- Plain-Postgres check of the migration: run against an empty database AFTER
-- supabase/tests/auth_stub.sql and the migration. Fails loudly on any problem.
-- (On real Supabase use `supabase db reset` + `supabase test db` instead.)
\set ON_ERROR_STOP on

-- Two players sign up through "Supabase Auth".
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'asha@example.com', '{"username":"asha_in","region":"IN","phone":"+919812345678"}'),
  ('00000000-0000-0000-0000-00000000000b', 'ben@example.com',  '{"username":"ben_au","region":"AU","phone":"+61412345678"}');

do $$ begin
  assert (select count(*) from public.profiles) = 2, 'profiles created by trigger';
end $$;

-- Offensive usernames are rejected by the database, even if the app is bypassed.
do $$ begin
  begin
    insert into auth.users (id, email, raw_user_meta_data) values
      ('00000000-0000-0000-0000-00000000000c', 'x@example.com', '{"username":"Sh1tLord","region":"GB","phone":"+447700900123"}');
    raise exception 'offensive username was accepted';
  exception when check_violation then null;
  end;
  assert public.username_is_allowed('Essex_trader'), 'Essex is fine';
end $$;

-- Act as Asha.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);

-- Asha plays today's daily. The database picks it, checks it and scores it.
do $$ declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  p public.puzzles := public.get_daily('country:IN', today);
  r public.game_results;
begin
  assert p.id = (public.get_daily('country:IN', today)).id, 'same daily all day';
  r := public.submit_result(p.id, 'daily', array[p.payload ->> 'answer'], 2, 30000, today);
  assert r.won and r.region = 'IN', 'won, region stamped from profile';
  assert r.points = 60 * (case p.difficulty when 'easy' then 1 when 'medium' then 1.5 else 2 end) + 10 - 6, 'server-side points';
  perform set_config('test.points', r.points::text, false);
  begin
    perform public.submit_result(p.id, 'daily', array[p.payload ->> 'answer'], 0, 1000, today);
    raise exception 'duplicate daily accepted';
  exception when unique_violation then null;
  end;
end $$;

do $$ begin
  -- Only her own profile is visible (so nobody can read other people's phone numbers).
  assert (select count(*) from public.profiles) = 1, 'sees only own profile';
  -- Leaderboard shows both players, without private fields.
  assert (select count(*) from public.get_leaderboard(null, 50, null)) = 2, 'global leaderboard';
  assert (select count(*) from public.get_leaderboard(array['IN','AU'], 50, null)) = 2, 'APAC leaderboard';
  assert (select points from public.get_leaderboard(array['IN'], 50, null) limit 1) = current_setting('test.points')::int, 'country leaderboard';
  assert (select count(*) from public.get_leaderboard(array['GB'], 50, null)) = 0, 'empty country leaderboard';
end $$;

-- Things a modified app might try. Each one must be refused.
do $$ declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  attempt text;
begin
  foreach attempt in array array[
    -- write a score directly
    $q$insert into public.game_results (user_id, game_type, puzzle_id, mode, region, won, guesses, hints_used, points, duration_ms)
       values ('00000000-0000-0000-0000-00000000000a', 'bizword', 'bw-g-002', 'practice', 'IN', true, 1, 0, 500, 1)$q$,
    -- stop early and claim a finished round
    $q$select public.submit_result('bw-g-002', 'practice', array['MARGIN'], 0, 1000)$q$,
    -- guess the same word twice, use the wrong length, skip hints with a negative number
    $q$select public.submit_result('bw-g-002', 'practice', array['MARGIN', 'MARGIN', 'PROFIT'], 0, 1000)$q$,
    $q$select public.submit_result('bw-g-002', 'practice', array['ASSET', 'PROFIT'], 0, 1000)$q$,
    $q$select public.submit_result('bw-g-002', 'practice', array['PROFIT'], -5, 1000)$q$,
    -- the other games: two answers, too many hints, an unfinished round, swapping a hole, moving on after winning
    $q$select public.submit_result('qz-g-001', 'practice', array['Back to basics', 'Business to business'], 0, 1000)$q$,
    $q$select public.submit_result('qz-g-001', 'practice', array['Business to business'], 2, 1000)$q$,
    $q$select public.submit_result('lg-g-001', 'practice', array['Honda'], 0, 1000)$q$,
    $q$select public.submit_result('lg-g-001', 'practice', array['Toyota', 'Honda'], 0, 1000)$q$,
    $q$select public.submit_result('gs-g-001', 'practice', array_fill('6-8'::text, array[15]), 0, 1000)$q$,
    $q$select public.submit_result('gs-g-001', 'practice', array['0-99'], 0, 1000)$q$,
    $q$select public.submit_result('gs-g-001', 'practice', array['drop'], 0, 1000)$q$,
    -- peek at tomorrow, the schedule, drafts or matches
    format($q$select public.get_daily('country:IN', %L)$q$, today + 1),
    $q$select public.schedule_dailies(7)$q$,
    $q$select public.fill_daily('world', '2030-01-01', 'bizword')$q$,
    $q$select * from public.matches$q$,
    $q$select * from public.admins$q$,
    -- add content or approve it
    $q$insert into public.puzzles (id, game_type, regions, sector, difficulty, fact, payload)
       values ('x', 'bizword', array['IN'], 'General', 'easy', 'f', '{"answer":"HACKS","hints":["h"]}')$q$,
    $q$select public.review_candidate(gen_random_uuid(), true)$q$
  ] loop
    begin
      execute attempt;
    exception when others then continue;
    end;
    raise exception 'ACCEPTED: %', attempt;
  end loop;
  assert (select count(*) from public.daily_puzzles) = 0, 'schedule is hidden from players';
  assert (select count(*) from public.puzzle_candidates) = 0, 'drafts are hidden from players';
end $$;

-- Cannot give herself premium.
do $$ begin
  begin
    update public.profiles set is_premium = true where id = '00000000-0000-0000-0000-00000000000a';
    raise exception 'premium self-upgrade allowed';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Can change region; and cannot touch Ben's profile (silently 0 rows).
update public.profiles set region = 'GB' where id = '00000000-0000-0000-0000-00000000000a';
update public.profiles set region = 'GB' where id = '00000000-0000-0000-0000-00000000000b';
reset role;
do $$ begin
  assert (select region from public.profiles where username = 'asha_in') = 'GB', 'own region updated';
  assert (select region from public.profiles where username = 'ben_au') = 'AU', 'other profile untouched';
end $$;

-- Review queue: the feed (secret key) drafts, an admin approves, players then see it.
set role service_role;
select set_config('request.jwt.claim.sub', '', false);
insert into public.puzzle_candidates (regions, category, sector, difficulty, fact, payload) values
  (array['AU'], 'companies', 'Retail', 'easy', 'A test fact.', '{"answer":"TESTCO","hints":["A test"]}'),
  (array['AU'], 'companies', 'Retail', 'easy', 'Gives it away.', '{"answer":"LEAKY","hints":["It is leaky"]}'),
  (array['AU'], 'companies', 'Retail', 'easy', 'Already live.', '{"answer":"PROFIT","hints":["Bottom line"]}');
select public.schedule_dailies(14);
reset role;
do $$ begin
  assert (select count(*) from public.daily_puzzles where day >= (now() at time zone 'UTC')::date) >= 14 * 12 * 4, 'two weeks for all 12 scopes and 4 games';
  assert not exists (select 1 from public.daily_puzzles group by scope, puzzle_id having count(*) > 1), 'no repeats while fresh puzzles remain';
  assert not exists (select 1 from public.daily_puzzles d join public.puzzles p on p.id = d.puzzle_id join public.scopes s on s.key = d.scope
                     where not (p.regions @> array['GLOBAL'] or p.regions && s.countries)), 'dailies match their region';
end $$;
insert into public.admins (user_id) values ('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ declare
  ok uuid; leaky uuid; dup uuid; live text; bad uuid;
begin
  select id into ok from public.puzzle_candidates where payload ->> 'answer' = 'TESTCO';
  select id into leaky from public.puzzle_candidates where payload ->> 'answer' = 'LEAKY';
  select id into dup from public.puzzle_candidates where payload ->> 'answer' = 'PROFIT';
  live := public.review_candidate(ok, true);
  assert (select active from public.puzzles where id = live), 'approved draft is live';
  foreach bad in array array[ok, leaky, dup] loop
    begin
      perform public.review_candidate(bad, true);
    exception when others then continue;
    end;
    raise exception 'approved a bad or already reviewed draft';
  end loop;
  assert public.review_candidate(leaky, false) is null, 'rejecting works';
  -- Retiring a puzzle clears it from future days.
  update public.puzzles set active = false where id = (select puzzle_id from public.daily_puzzles order by day desc limit 1);
  assert not exists (select 1 from public.daily_puzzles d join public.puzzles p on p.id = d.puzzle_id
                     where not p.active and d.day > current_date + 2), 'retired puzzle unscheduled';
  assert public.schedule_dailies(14) > 0, 'admin refills the gap';
end $$;

-- Broken puzzles of any game are refused, whoever saves them.
do $$ declare
  bad record;
begin
  for bad in select * from (values
    ('quiz', '{"question":"Q?","options":["A","B","C","a"],"answer":"A"}'),
    ('quiz', '{"question":"Q?","options":["A","B","C","D"],"answer":"E"}'),
    ('quiz', '{"question":" ","options":["A","B","C","D"],"answer":"A"}'),
    ('quiz', '{"question":"what does b2b stand for? ","options":["A","B","C","D"],"answer":"A"}'), -- already live
    ('logos', '{"options":["A","B","C","D","E","F"],"answer":"A","colors":["red","#FFFFFF"],"clues":["x","y","z"]}'),
    ('logos', '{"options":["Acme","B","C","D","E","F"],"answer":"Acme","colors":["#000000","#FFFFFF"],"clues":["x","y","not acme"]}'),
    ('logos', '{"options":["Acme","B","C","D","E","F"],"answer":"Acme","colors":["#000000","#FFFFFF"],"clues":["x","y","z"],"logo":{"size":24,"color":"#000000","d":"M0 0\"/><script>"}}'),
    ('gridswap', '{"words":["ASSET","AUDIT","BRAND","YIELD","INDEX","HEDGE"],"start":"ABCDEF.G.HIJKLMN.O.PQRSTU"}'),
    ('chess', '{}')
  ) v(game, payload) loop
    begin
      insert into public.puzzles (id, game_type, regions, category, sector, difficulty, fact, payload)
      values ('bad', bad.game, array['GLOBAL'], 'ideas', 'General', 'easy', 'f', bad.payload::jsonb);
    exception when check_violation or unique_violation then continue;
    end;
    raise exception 'ACCEPTED a broken % puzzle: %', bad.game, bad.payload;
  end loop;
end $$;
reset role;

-- An account added in the Supabase dashboard has no username, region or phone, and still works.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'dash1@example.com', '{"email_verified":true}'),
  ('00000000-0000-0000-0000-0000000000d2', 'dash2@example.com', null);
do $$ begin
  if (select count(distinct username) from public.profiles
      where id::text like '%0000d_' and username::text ~ '^player_[0-9]{8}$' and region = 'AU' and phone is null) <> 2 then
    raise exception 'dashboard accounts did not get a working profile';
  end if;
end $$;

-- Helping a player who can't sign in: admins and the SQL editor may, players and visitors may not.
insert into auth.sessions (user_id) values ('00000000-0000-0000-0000-0000000000d2');
do $$ declare
  who text; note text;
begin
  perform set_config('request.jwt.claim.sub', '', false); -- the SQL editor
  note := public.admin_set_password(' DASH2@example.com ', 'puzzles123');
  assert note like '%isn''t verified%', 'says the email still needs verifying';
  assert (select encrypted_password = extensions.crypt('puzzles123', encrypted_password) from auth.users where email = 'dash2@example.com'), 'password works';
  assert not exists (select 1 from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000d2'), 'signed out everywhere';
  perform public.admin_confirm_email('dash2@example.com');
  assert (select email_verified from public.admin_find_players('DASH2')), 'verified';
  begin perform public.admin_set_password('dash2@example.com', 'short1'); raise exception 'ACCEPTED a weak password';
  exception when raise_exception then if sqlerrm like 'ACCEPTED%' then raise; end if; end;
  begin perform public.admin_confirm_email('nobody@example.com'); raise exception 'ACCEPTED an unknown email';
  exception when raise_exception then if sqlerrm like 'ACCEPTED%' then raise; end if; end;

  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false); -- an ordinary player
  foreach who in array array['anon', 'authenticated'] loop
    execute format('set local role %I', who);
    begin perform public.admin_set_password('dash2@example.com', 'hacked1234'); raise exception 'ACCEPTED % setting a password', who;
    exception when insufficient_privilege then null; end;
    begin perform public.admin_find_players(''); raise exception 'ACCEPTED % listing players', who;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
  perform set_config('request.jwt.claim.sub', '', false);
end $$;

select 'ALL SCHEMA CHECKS PASSED' as result;
