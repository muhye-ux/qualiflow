-- 0002 Authentication (Better Auth), organization registration and invitations (M2).
--
-- Better Auth connects as auth_service: it can manage identities, sessions and credentials,
-- but cannot read any organization data. The application (app_user) cannot read sessions,
-- passwords or verification tokens.

-- ---------------------------------------------------------------------------
-- Users: fields Better Auth needs
-- ---------------------------------------------------------------------------
alter table users add column email_verified boolean not null default false;
alter table users add column image text;

create function users_sync_verified_at() returns trigger language plpgsql as $$
begin
  if new.email_verified and new.email_verified_at is null then
    new.email_verified_at := now();
  elsif not new.email_verified then
    new.email_verified_at := null;
  end if;
  return new;
end $$;
create trigger users_sync_verified_at before insert or update of email_verified on users
  for each row execute function users_sync_verified_at();

-- ---------------------------------------------------------------------------
-- Better Auth tables
-- ---------------------------------------------------------------------------
create table auth_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token text not null unique,
  expires_at timestamptz not null,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index auth_sessions_user_idx on auth_sessions (user_id);

create table auth_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  account_id text not null,
  provider_id text not null,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index auth_accounts_user_idx on auth_accounts (user_id);

create table auth_verifications (
  id uuid primary key default gen_random_uuid(),
  identifier text not null,
  value text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index auth_verifications_identifier_idx on auth_verifications (identifier);

create table auth_rate_limits (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  count int not null,
  last_request bigint not null
);

-- ---------------------------------------------------------------------------
-- Roles and grants for the auth service
-- (the role itself is created by the migration runner from DATABASE_AUTH_URL)
-- ---------------------------------------------------------------------------
grant usage on schema public to auth_service;
grant select, insert, update, delete on users, auth_sessions, auth_accounts, auth_verifications, auth_rate_limits
  to auth_service;
create policy auth_service_all on users for all to auth_service using (true) with check (true);

-- The application must never touch credentials or sessions directly.
revoke all on auth_sessions, auth_accounts, auth_verifications, auth_rate_limits from app_user;
-- New users are created by the auth service only.
revoke insert, delete on users from app_user;

-- ---------------------------------------------------------------------------
-- Organization registration (AC 1)
-- Runs as the function owner, but only for the signed-in, verified user in app.user_id.
-- ---------------------------------------------------------------------------
create function register_organization(
  p_name text, p_slug text, p_country char(2), p_timezone text, p_locale text,
  p_currency char(3), p_region text, p_trial_days int default 14
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := app_user_id();
  v_org uuid;
  v_member uuid;
  v_plan uuid;
  v_verified boolean;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select email_verified into v_verified from users where id = v_user;
  if not coalesce(v_verified, false) then
    raise exception 'email address not verified' using errcode = '28000';
  end if;

  insert into organizations (name, slug, country, default_timezone, default_locale, currency, data_region)
  values (p_name, p_slug, upper(p_country), p_timezone, p_locale, upper(p_currency), p_region)
  returning id into v_org;

  insert into organization_users (organization_id, user_id, status, joined_at)
  values (v_org, v_user, 'active', now())
  returning id into v_member;

  insert into user_roles (organization_id, organization_user_id, role_id)
  select v_org, v_member, id from roles where key = 'org_admin' and organization_id is null;

  -- Free trial on the Growth plan (plan limits apply from day one).
  select id into v_plan from subscription_plans where key = 'growth' and active;
  insert into subscriptions (organization_id, plan_id, status, trial_ends_at, current_period_end)
  values (v_org, v_plan, 'trialing', now() + make_interval(days => p_trial_days), now() + make_interval(days => p_trial_days));

  perform set_config('app.org_id', v_org::text, true);
  insert into audit_logs (organization_id, actor_user_id, actor_kind, action, entity_type, entity_id, after)
  values (v_org, v_user, 'internal', 'organization.registered', 'organization', v_org,
          jsonb_build_object('name', p_name, 'slug', p_slug, 'country', upper(p_country), 'region', p_region));
  return v_org;
end $$;
revoke all on function register_organization(text, text, char, text, text, char, text, int) from public;
grant execute on function register_organization(text, text, char, text, text, char, text, int) to app_user;

-- ---------------------------------------------------------------------------
-- Invitations (AC 2)
-- ---------------------------------------------------------------------------
create unique index invitations_one_open_per_email on invitations (organization_id, email)
  where accepted_at is null and revoked_at is null;

-- Look up an invitation by token for the accept page, before the user belongs to the organization.
create function invitation_preview(p_token_hash bytea)
returns table (organization_name text, email citext, expires_at timestamptz, state text)
language sql stable security definer set search_path = public as $$
  select o.name, i.email, i.expires_at,
         case when i.revoked_at is not null then 'revoked'
              when i.accepted_at is not null then 'accepted'
              when i.expires_at < now() then 'expired'
              else 'open' end
  from invitations i join organizations o on o.id = i.organization_id
  where i.token_hash = p_token_hash and o.status = 'active'
$$;
revoke all on function invitation_preview(bytea) from public;
grant execute on function invitation_preview(bytea) to app_user;

-- Accept an invitation as the signed-in user. The invitation email must match the user's email.
create function accept_invitation(p_token_hash bytea) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := app_user_id();
  v_email citext;
  v_inv invitations%rowtype;
  v_member uuid;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select email into v_email from users where id = v_user;

  select * into v_inv from invitations where token_hash = p_token_hash for update;
  if not found or v_inv.revoked_at is not null then
    raise exception 'invitation not found' using errcode = 'P0002';
  end if;
  if v_inv.accepted_at is not null then
    raise exception 'invitation already used' using errcode = 'P0001';
  end if;
  if v_inv.expires_at < now() then
    raise exception 'invitation expired' using errcode = 'P0001';
  end if;
  if v_inv.email <> v_email then
    raise exception 'invitation was sent to a different email address' using errcode = '42501';
  end if;
  if not exists (select 1 from organizations where id = v_inv.organization_id and status = 'active') then
    raise exception 'organization is not active' using errcode = 'P0001';
  end if;

  insert into organization_users (organization_id, user_id, status, invited_by, invited_at, joined_at)
  values (v_inv.organization_id, v_user, 'active', v_inv.invited_by, v_inv.created_at, now())
  on conflict (organization_id, user_id)
    do update set status = 'active', joined_at = now()
  returning id into v_member;

  insert into user_roles (organization_id, organization_user_id, role_id)
  select v_inv.organization_id, v_member, r.id
  from roles r
  where r.id = any (v_inv.role_ids)
    and (r.organization_id is null or r.organization_id = v_inv.organization_id)
  on conflict do nothing;

  -- The invitation link proves the user controls this email address.
  update users set email_verified = true where id = v_user and not email_verified;
  update invitations set accepted_at = now() where id = v_inv.id;

  perform set_config('app.org_id', v_inv.organization_id::text, true);
  insert into audit_logs (organization_id, actor_user_id, actor_kind, action, entity_type, entity_id, after)
  values (v_inv.organization_id, v_user, 'internal', 'invitation.accepted', 'organization_user', v_member,
          jsonb_build_object('email', v_email, 'role_ids', v_inv.role_ids));
  return v_inv.organization_id;
end $$;
revoke all on function accept_invitation(bytea) from public;
grant execute on function accept_invitation(bytea) to app_user;

-- Organizations the signed-in user belongs to (for choosing the active organization after login).
create function my_organizations()
returns table (organization_id uuid, name text, slug citext, status organization_status)
language sql stable security definer set search_path = public as $$
  select o.id, o.name, o.slug, o.status
  from organization_users ou join organizations o on o.id = ou.organization_id
  where ou.user_id = app_user_id() and ou.status = 'active'
  order by ou.joined_at nulls last, o.name
$$;
revoke all on function my_organizations() from public;
grant execute on function my_organizations() to app_user;

-- Permission keys of the current user in the current organization.
create function my_permissions() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct p.key order by p.key), '{}')
  from organization_users ou
  join organizations o on o.id = ou.organization_id and o.status = 'active'
  join user_roles ur on ur.organization_user_id = ou.id
  join role_permissions rp on rp.role_id = ur.role_id
  join permissions p on p.id = rp.permission_id
  where ou.user_id = app_user_id() and ou.organization_id = app_org_id() and ou.status = 'active'
$$;
revoke all on function my_permissions() from public;
grant execute on function my_permissions() to app_user;
