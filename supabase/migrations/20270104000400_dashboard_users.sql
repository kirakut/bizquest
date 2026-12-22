-- Let accounts be added in the Supabase dashboard (Authentication > Users > Add user).
-- That form asks only for an email and password, and the profile then had no
-- username, region or phone, so the whole account was refused.
-- The app still asks for all three, and a username that breaks the rules is still refused.
alter table public.profiles alter column phone drop not null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := new.raw_user_meta_data ->> 'username';
begin
  -- Digits only after the prefix, so a made-up name never trips the username filter.
  while v_name is null or (new.raw_user_meta_data ->> 'username' is null
                           and exists (select 1 from public.profiles p where p.username = v_name::citext)) loop
    v_name := 'player_' || lpad(floor(random() * 100000000)::bigint::text, 8, '0');
  end loop;

  insert into public.profiles (id, username, region, phone)
  values (
    new.id,
    v_name,
    coalesce(new.raw_user_meta_data ->> 'region', 'AU'),
    new.raw_user_meta_data ->> 'phone'
  );
  return new;
end;
$$;
