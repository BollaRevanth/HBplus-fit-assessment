begin;

create table if not exists public.allowed_email_domains (
  domain text primary key,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.allowed_email_domains (domain) values ('hbplus.fit') on conflict do nothing;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text,
  avatar_url text,
  role text not null default 'user' check (role in ('admin', 'user')),
  last_login_at timestamptz default now(),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.auth_audit_logs (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  email_masked text not null,
  event_type text not null check (event_type in ('LOGIN_SUCCESS', 'DOMAIN_BLOCKED', 'LOGOUT', 'ROLE_CHANGED')),
  platform text not null check (platform in ('web', 'android', 'ios')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists auth_audit_logs_recent on public.auth_audit_logs (created_at desc, id desc);

-- Updating this one row serializes role changes, including at repeatable-read isolation.
create schema if not exists hb_private;
revoke all on schema hb_private from public, anon, authenticated;
create table if not exists hb_private.role_lock (id boolean primary key check (id), version bigint not null default 0);
insert into hb_private.role_lock (id) values (true) on conflict do nothing;

create or replace function public.mask_email(p_email text) returns text
language sql immutable set search_path = '' as $$
  select case when lower(btrim(p_email)) ~ '^[^@[:space:]]+@[a-z0-9.-]+$'
    then left(lower(btrim(p_email)), 1) || '***@' || split_part(lower(btrim(p_email)), '@', 2)
    else '***' end;
$$;

create or replace function public.is_allowed_email(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(lower(regexp_replace(p_email, '^[[:space:]]+|[[:space:]]+$', '', 'g'))
    ~ '^[^@[:space:]]+@[a-z0-9.-]+$', false)
    and exists (select from public.allowed_email_domains
      where domain = split_part(lower(regexp_replace(p_email, '^[[:space:]]+|[[:space:]]+$', '', 'g')), '@', 2)
      and is_active);
$$;

create or replace function public.is_active_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from auth.sessions s where s.user_id = auth.uid()
    and s.id::text = auth.jwt() ->> 'session_id'
    and (s.not_after is null or s.not_after > now()));
$$;

create or replace function public.is_allowed_jwt_user() returns boolean
language sql stable set search_path = '' as $$
  select public.is_allowed_email(auth.jwt() ->> 'email') and public.is_active_session()
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'provider' = 'google', false);
$$;

-- The function owner can read profiles without re-entering its RLS policy.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_allowed_jwt_user()
    and exists (select from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.protect_profile_role_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  platform_name text := coalesce(nullif(current_setting('hb.portal_platform', true), ''), 'web');
begin
  if new.id is distinct from old.id or new.email is distinct from old.email then
    raise exception 'profile_identity_is_immutable' using errcode = '42501';
  end if;
  if new.role is distinct from old.role then
    update hb_private.role_lock set version = version + 1 where id;
    -- Authenticated callers must still be admins after waiting on the role lock.
    if auth.uid() is not null and not public.is_admin() then
      raise exception 'admin_required' using errcode = '42501';
    end if;
    if old.role = 'admin' and (select count(*) from public.profiles p
      where p.role = 'admin' and public.is_allowed_email(p.email)) <= 1 and public.is_allowed_email(old.email) then
      raise exception 'last_admin' using errcode = '23514';
    end if;
    if auth.uid() is not null then
      insert into public.auth_audit_logs (user_id, email_masked, event_type, platform, metadata)
      values (auth.uid(), public.mask_email(auth.jwt() ->> 'email'), 'ROLE_CHANGED', platform_name,
        jsonb_build_object('targetId', old.id, 'role', new.role));
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists protect_profile_role_changes on public.profiles;
create trigger protect_profile_role_changes before update on public.profiles
for each row execute function public.protect_profile_role_changes();

create or replace function public.change_profile_role(p_id uuid, p_role text, p_platform text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('admin', 'user') or p_platform is null
    or p_platform not in ('web', 'android', 'ios') then
    raise exception 'invalid_role_change' using errcode = '22023';
  end if;
  perform set_config('hb.portal_platform', p_platform, true);
  update public.profiles p set role = p_role where id = p_id returning to_jsonb(p) into result;
  return result;
end;
$$;

create or replace function public.before_user_created(event jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_email text := event -> 'user' ->> 'email';
begin
  if not public.is_allowed_email(v_email) then
    insert into public.auth_audit_logs (email_masked, event_type, platform, metadata)
    values (public.mask_email(v_email), 'DOMAIN_BLOCKED', 'web', '{"source":"before_user_created","platformKnown":false}');
    return jsonb_build_object('error', jsonb_build_object('http_code', 400,
      'message', 'Access restricted. Please login using your official domain email.'));
  end if;
  return '{}'::jsonb;
end;
$$;

alter table public.allowed_email_domains enable row level security;
alter table public.profiles enable row level security;
alter table public.auth_audit_logs enable row level security;

revoke all on public.allowed_email_domains, public.profiles, public.auth_audit_logs from anon, authenticated, public;
grant select on public.allowed_email_domains to authenticated;
grant select on public.profiles to authenticated;
grant insert (id, email, full_name, avatar_url, last_login_at), update (id, email, full_name, avatar_url, last_login_at, role)
  on public.profiles to authenticated;
grant select on public.auth_audit_logs to authenticated;
grant insert (user_id, email_masked, event_type, platform, metadata) on public.auth_audit_logs to authenticated;
revoke all on sequence public.auth_audit_logs_id_seq from anon, authenticated, public;
grant usage on sequence public.auth_audit_logs_id_seq to authenticated;

grant usage on schema public to supabase_auth_admin;
grant select on public.allowed_email_domains to supabase_auth_admin;
grant insert on public.auth_audit_logs to supabase_auth_admin;
grant usage, select on sequence public.auth_audit_logs_id_seq to supabase_auth_admin;

revoke execute on function public.before_user_created(jsonb), public.protect_profile_role_changes()
  from authenticated, anon, public;
grant execute on function public.before_user_created(jsonb) to supabase_auth_admin;
revoke execute on function public.is_allowed_email(text), public.is_active_session(), public.is_allowed_jwt_user(),
  public.is_admin(), public.mask_email(text), public.change_profile_role(uuid, text, text) from anon, public;
grant execute on function public.is_allowed_email(text), public.mask_email(text) to supabase_auth_admin, authenticated;
grant execute on function public.is_active_session(), public.is_allowed_jwt_user(), public.is_admin(),
  public.change_profile_role(uuid, text, text) to authenticated;

drop policy if exists domains_read_admin on public.allowed_email_domains;
create policy domains_read_admin on public.allowed_email_domains for select to authenticated using ((select public.is_admin()));
drop policy if exists domains_hook_read on public.allowed_email_domains;
create policy domains_hook_read on public.allowed_email_domains for select to supabase_auth_admin using (true);

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (
  ((select public.is_allowed_jwt_user()) and id = (select auth.uid())) or (select public.is_admin()));
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated with check (
  (select public.is_allowed_jwt_user()) and id = (select auth.uid()) and role = 'user'
  and email = (select auth.jwt() ->> 'email'));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated using (
  ((select public.is_allowed_jwt_user()) and id = (select auth.uid())) or (select public.is_admin()))
with check (
  ((select public.is_allowed_jwt_user()) and id = (select auth.uid())) or (select public.is_admin()));

drop policy if exists audit_read on public.auth_audit_logs;
create policy audit_read on public.auth_audit_logs for select to authenticated using ((select public.is_admin()));
drop policy if exists audit_insert on public.auth_audit_logs;
create policy audit_insert on public.auth_audit_logs for insert to authenticated with check (
  (select public.is_allowed_jwt_user()) and user_id = (select auth.uid())
  and email_masked = (select public.mask_email(auth.jwt() ->> 'email'))
  and ((event_type in ('LOGIN_SUCCESS', 'LOGOUT') and metadata = '{}'::jsonb)
    or (event_type = 'ROLE_CHANGED' and (select public.is_admin()) and metadata = '{}'::jsonb)));
drop policy if exists audit_hook_insert on public.auth_audit_logs;
create policy audit_hook_insert on public.auth_audit_logs for insert to supabase_auth_admin
with check (event_type = 'DOMAIN_BLOCKED' and user_id is null);

commit;

-- Test on a sandbox project. Also switch ALLOWED_DOMAIN and EXPO_PUBLIC_ALLOWED_DOMAIN locally.
-- insert into public.allowed_email_domains (domain) values ('gmail.com')
-- on conflict (domain) do update set is_active = true;
-- After testing, remove the temporary permission before publishing:
-- delete from public.allowed_email_domains where domain = 'gmail.com';
