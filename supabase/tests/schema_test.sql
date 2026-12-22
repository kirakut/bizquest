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

insert into public.game_results (user_id, game_type, puzzle_id, mode, day_key, region, won, guesses, hints_used, points, duration_ms)
values ('00000000-0000-0000-0000-00000000000a', 'bizword', 'bw-g-001', 'daily', '2027-01-04', 'US', true, 2, 12, 55, 30000);

do $$ begin
  -- Region stamped from profile, not from the client ('US' was sent).
  assert (select region from public.game_results limit 1) = 'IN', 'region stamped from profile';
  -- Only her own profile is visible (so nobody can read other people's phone numbers).
  assert (select count(*) from public.profiles) = 1, 'sees only own profile';
  -- Leaderboard shows both players, without private fields.
  assert (select count(*) from public.get_leaderboard(null, 50, null)) = 2, 'global leaderboard';
  assert (select count(*) from public.get_leaderboard(array['IN','AU'], 50, null)) = 2, 'APAC leaderboard';
  assert (select points from public.get_leaderboard(array['IN'], 50, null) limit 1) = 55, 'country leaderboard';
  assert (select count(*) from public.get_leaderboard(array['GB'], 50, null)) = 0, 'empty country leaderboard';
end $$;

-- Second daily result for the same day is refused.
do $$ begin
  begin
    insert into public.game_results (user_id, game_type, puzzle_id, mode, day_key, region, won, guesses, hints_used, points, duration_ms)
    values ('00000000-0000-0000-0000-00000000000a', 'bizword', 'bw-g-001', 'daily', '2027-01-04', 'IN', true, 1, 0, 70, 1000);
    raise exception 'duplicate daily accepted';
  exception when unique_violation then null;
  end;
end $$;

-- Cannot post a score as someone else.
do $$ begin
  begin
    insert into public.game_results (user_id, game_type, puzzle_id, mode, region, won, guesses, hints_used, points, duration_ms)
    values ('00000000-0000-0000-0000-00000000000b', 'bizword', 'bw-g-002', 'practice', 'AU', true, 1, 0, 70, 1000);
    raise exception 'wrote a score for another user';
  exception when insufficient_privilege then null;
  end;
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

select 'ALL SCHEMA CHECKS PASSED' as result;
