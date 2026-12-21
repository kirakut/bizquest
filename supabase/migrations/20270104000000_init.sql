-- BizQuest initial schema (phase 1: cloud accounts, scores, leaderboards).
-- The prototype app works without this. It is used once EXPO_PUBLIC_SUPABASE_URL is set.
--
-- Privacy rule from the requirements: we keep only email + password (both in
-- Supabase Auth, password hashed by Supabase) and phone (profiles.phone,
-- readable only by its owner).

create extension if not exists citext;

-- ---------------------------------------------------------------- regions
create table public.regions (
  code text primary key check (code ~ '^[A-Z]{2}$|^GLOBAL$'),
  name text not null,
  time_zone text not null,
  active boolean not null default true
);

insert into public.regions (code, name, time_zone) values
  ('IN', 'India', 'Asia/Kolkata'),
  ('AU', 'Australia', 'Australia/Sydney'),
  ('US', 'United States', 'America/New_York'),
  ('GB', 'United Kingdom', 'Europe/London');

-- ---------------------------------------------------------------- username blocklist
-- Mirrors packages/game-engine/src/profile/profile.ts. Admins add words here
-- without an app release.
create table public.blocked_words (
  word text primary key check (word = lower(word))
);

insert into public.blocked_words (word) values
  ('fuck'), ('shit'), ('cunt'), ('bitch'), ('bastard'), ('dick'), ('cock'), ('pussy'), ('slut'),
  ('whore'), ('nigg'), ('fag'), ('retard'), ('rapist'), ('nazi'), ('hitler'), ('porn'),
  ('chutiya'), ('madarchod'), ('bhenchod'), ('gandu'), ('randi'), ('wanker'), ('twat'),
  ('admin'), ('moderator'), ('bizquest');

create or replace function public.username_is_allowed(name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with norm as (
    select regexp_replace(
             regexp_replace(translate(lower(name), '013457@$8', 'oieastasb'), '[^a-z]', '', 'g'),
             '(.)\1+', '\1', 'g') as n
  )
  select name ~ '^[A-Za-z0-9_]{3,20}$'
     and not exists (
       select 1 from public.blocked_words b, norm
       where norm.n like '%' || regexp_replace(b.word, '(.)\1+', '\1', 'g') || '%'
          or lower(name) like '%' || b.word || '%'
     );
$$;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username citext not null unique check (public.username_is_allowed(username::text)),
  region text not null references public.regions (code),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  is_premium boolean not null default false, -- monetisation placeholder
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Create the profile when someone signs up. The app passes username, region
-- and phone as sign-up metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username, region, phone)
  values (
    new.id,
    new.raw_user_meta_data ->> 'username',
    new.raw_user_meta_data ->> 'region',
    new.raw_user_meta_data ->> 'phone'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- puzzles
-- Content for every game type. payload holds game-specific fields
-- (BizWord: answer, hints). Answers will move behind an Edge Function in a
-- later phase so they never reach the phone before a round is played.
create table public.puzzles (
  id text primary key,
  game_type text not null,
  regions text[] not null check (cardinality(regions) > 0),
  sector text not null,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  fact text not null,
  payload jsonb not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index puzzles_game_type_idx on public.puzzles (game_type) where active;

-- ---------------------------------------------------------------- game results
create table public.game_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_type text not null,
  puzzle_id text not null,
  mode text not null check (mode in ('daily', 'practice', 'duel', 'online')),
  day_key date,
  region text not null references public.regions (code),
  won boolean not null,
  guesses smallint not null check (guesses between 0 and 20),
  hints_used smallint not null check (hints_used between 0 and 10),
  points integer not null check (points between 0 and 500),
  duration_ms integer not null check (duration_ms >= 0),
  created_at timestamptz not null default now(),
  check ((mode = 'daily') = (day_key is not null))
);
-- One daily result per player per game per day.
create unique index game_results_one_daily
  on public.game_results (user_id, game_type, day_key) where mode = 'daily';
create index game_results_user_idx on public.game_results (user_id, created_at desc);
create index game_results_region_time_idx on public.game_results (region, created_at desc);

-- Region is stamped from the profile, not trusted from the client.
create or replace function public.stamp_result_region()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select region into new.region from public.profiles where id = new.user_id;
  return new;
end;
$$;

create trigger game_results_stamp_region
  before insert on public.game_results
  for each row execute function public.stamp_result_region();

-- ---------------------------------------------------------------- matches (online multiplayer, phase 3)
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  game_type text not null,
  puzzle_id text not null,
  mode text not null check (mode in ('compete', 'collaborate')),
  status text not null default 'waiting' check (status in ('waiting', 'in_progress', 'finished', 'cancelled')),
  region text references public.regions (code),
  created_by uuid not null references public.profiles (id),
  cancelled_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.match_players (
  match_id uuid not null references public.matches (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  seat smallint not null check (seat between 0 and 3),
  points integer check (points between 0 and 500),
  joined_at timestamptz not null default now(),
  primary key (match_id, user_id),
  unique (match_id, seat)
);

create or replace function public.is_match_player(p_match uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.match_players where match_id = p_match and user_id = auth.uid());
$$;

-- ---------------------------------------------------------------- leaderboard
-- Returns only public fields (never email or phone).
create or replace function public.get_leaderboard(p_region text default null, p_limit int default 50, p_since timestamptz default null)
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
  where p_region is null or p.region = p_region
  group by p.id
  order by points desc, p.username
  limit least(greatest(p_limit, 1), 200);
$$;

-- ---------------------------------------------------------------- row level security
alter table public.regions enable row level security;
alter table public.blocked_words enable row level security;
alter table public.profiles enable row level security;
alter table public.puzzles enable row level security;
alter table public.game_results enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;

create policy "regions are public" on public.regions for select using (true);
create policy "puzzles readable when signed in" on public.puzzles for select to authenticated using (active);

create policy "read own profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "update own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "read own results" on public.game_results for select to authenticated using (user_id = auth.uid());
create policy "insert own results" on public.game_results for insert to authenticated with check (user_id = auth.uid());

create policy "players read their matches" on public.matches for select to authenticated using (public.is_match_player(id));
create policy "create matches" on public.matches for insert to authenticated with check (created_by = auth.uid());
create policy "players update their matches" on public.matches for update to authenticated using (public.is_match_player(id));
create policy "players read seats" on public.match_players for select to authenticated using (public.is_match_player(match_id));
create policy "join as yourself" on public.match_players for insert to authenticated with check (user_id = auth.uid());
create policy "update own seat" on public.match_players for update to authenticated using (user_id = auth.uid());

-- Users may change username, region and phone, but not premium status.
revoke update on public.profiles from authenticated;
grant update (username, region, phone, updated_at) on public.profiles to authenticated;

grant execute on function public.get_leaderboard(text, int, timestamptz) to anon, authenticated;
