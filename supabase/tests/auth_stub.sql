-- Minimal stand-in for the parts of Supabase that the migration uses, so the
-- schema can be checked on plain Postgres (CI, or a laptop without Docker).
-- Do NOT run this on a real Supabase project.
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- New Supabase projects don't expose tables automatically, so neither does this stub:
-- the migrations must grant everything the app needs.
create schema if not exists extensions;
alter table auth.users add column if not exists encrypted_password text, add column if not exists email_confirmed_at timestamptz,
  add column if not exists confirmation_token text, add column if not exists recovery_token text,
  add column if not exists recovery_sent_at timestamptz, add column if not exists last_sign_in_at timestamptz,
  add column if not exists created_at timestamptz default now(), add column if not exists updated_at timestamptz;
create table if not exists auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade);
