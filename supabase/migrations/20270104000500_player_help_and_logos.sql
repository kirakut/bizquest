-- Lets an admin help a player who can't sign in, without waiting for an email.
-- Use the Players tab of the admin page, or run these in the Supabase SQL editor:
--   select * from public.admin_find_players('name@example.com');
--   select public.admin_confirm_email('name@example.com');
--   select public.admin_set_password('name@example.com', 'a-new-password-1');
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

/** Refuses everyone except admins and the project owner working in the SQL editor. */
create or replace function public.require_admin()
returns void
language plpgsql
stable
set search_path = public
as $$
begin
  -- Requests through the API always switch to anon, authenticated or service_role first.
  if coalesce(current_setting('role', true), 'none') in ('none', 'postgres') and auth.uid() is null then return; end if;
  if not public.is_admin() then raise exception 'Admins only' using errcode = 'insufficient_privilege'; end if;
end;
$$;

create or replace function public.admin_find_players(p_search text default '')
returns table (email text, username text, email_verified boolean, joined timestamptz, last_sign_in timestamptz, last_reset_email timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.require_admin();
  return query
    select u.email::text, p.username::text, u.email_confirmed_at is not null, u.created_at, u.last_sign_in_at, u.recovery_sent_at
    from auth.users u left join public.profiles p on p.id = u.id
    where position(lower(trim(coalesce(p_search, ''))) in lower(u.email)) > 0
       or position(lower(trim(coalesce(p_search, ''))) in lower(p.username::text)) > 0
    order by u.created_at desc
    limit 50;
end;
$$;

create or replace function public.admin_confirm_email(p_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform public.require_admin();
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()), confirmation_token = '', updated_at = now()
  where lower(email) = lower(trim(p_email)) returning id into v_id;
  if v_id is null then raise exception 'No player has the email %', p_email; end if;
  return format('%s is verified and can sign in.', lower(trim(p_email)));
end;
$$;

create or replace function public.admin_set_password(p_email text, p_password text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_verified boolean;
begin
  perform public.require_admin();
  -- The same rule as the app. bcrypt ignores anything after 72 bytes.
  if coalesce(p_password, '') !~ '[A-Za-z]' or p_password !~ '[0-9]' or length(p_password) < 8 or octet_length(p_password) > 72 then
    raise exception 'Use 8 to 72 characters, with letters and numbers';
  end if;
  update auth.users
  set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), recovery_token = '', updated_at = now()
  where lower(email) = lower(trim(p_email)) returning id, email_confirmed_at is not null into v_id, v_verified;
  if v_id is null then raise exception 'No player has the email %', p_email; end if;
  -- Signs the player out everywhere, in case somebody else knew the old password.
  delete from auth.sessions where user_id = v_id and user_id is distinct from auth.uid();
  return format('Password changed for %s.', lower(trim(p_email)))
    || case when v_verified then '' else ' The email isn''t verified yet, so verify it too or they can''t sign in.' end;
end;
$$;

revoke all on function
  public.require_admin(), public.admin_find_players(text), public.admin_confirm_email(text), public.admin_set_password(text, text)
from public, anon, authenticated;
grant execute on function
  public.admin_find_players(text), public.admin_confirm_email(text), public.admin_set_password(text, text)
to authenticated;

-- ================================================================ starter puzzles
-- supabase/seed.sql may now improve a starter puzzle, unless a person has edited it.
alter table public.puzzles add column edited_at timestamptz;

create or replace function public.stamp_edited()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null then new.edited_at := now(); end if;
  return new;
end;
$$;
revoke all on function public.stamp_edited() from public, anon, authenticated;
create trigger puzzles_stamp_edited before insert or update on public.puzzles
  for each row execute function public.stamp_edited();

-- Logo Guess now shows the logo itself. These starters have no picture, so they retire.
update public.puzzles set active = false
where id in ('lg-g-002', 'lg-g-006', 'lg-g-007', 'lg-g-009', 'lg-g-010', 'lg-in-002', 'lg-in-006', 'lg-au-002', 'lg-au-006',
             'lg-us-002', 'lg-us-005', 'lg-gb-001', 'lg-gb-006');

create or replace function public.logo_ok(p_logo jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_logo is null or coalesce(
    jsonb_typeof(p_logo -> 'size') = 'number' and p_logo ->> 'color' ~ '^#[0-9A-Fa-f]{6}$'
    and p_logo ->> 'd' ~ '^[MmZzLlHhVvCcSsQqTtAaEe0-9\s,.+-]+$', false);
$$;
revoke all on function public.logo_ok(jsonb) from public, anon;
grant execute on function public.logo_ok(jsonb) to authenticated, service_role;
alter table public.puzzles add constraint puzzles_logo_ok check (public.logo_ok(payload -> 'logo'));
