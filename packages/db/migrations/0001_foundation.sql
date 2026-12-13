-- 0001 Foundation: tenancy, identity, roles, numbering, audit log, plans.
-- See docs/schema.md. Run by the migration runner as the admin role.
-- The application connects as app_user, which has no BYPASSRLS and owns no tables.

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Tenant context helpers. Values are set per transaction with set_config(..., true).
-- ---------------------------------------------------------------------------
create function app_org_id() returns uuid language sql stable as
  $$ select nullif(current_setting('app.org_id', true), '')::uuid $$;
create function app_user_id() returns uuid language sql stable as
  $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
create function app_supplier_id() returns uuid language sql stable as
  $$ select nullif(current_setting('app.supplier_id', true), '')::uuid $$;
create function app_actor_kind() returns text language sql stable as
  $$ select coalesce(nullif(current_setting('app.actor_kind', true), ''), 'none') $$;
create function app_is_internal() returns boolean language sql stable as
  $$ select app_actor_kind() = 'internal' and app_org_id() is not null $$;

create function set_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type organization_status as enum ('active', 'suspended', 'closed');
create type membership_status as enum ('invited', 'active', 'removed');
create type actor_kind as enum ('internal', 'supplier', 'platform', 'system');
create type subscription_status as enum ('trialing', 'active', 'past_due', 'canceled', 'paused');
create type billing_interval as enum ('month', 'year');

-- ---------------------------------------------------------------------------
-- Organizations and users
-- ---------------------------------------------------------------------------
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 200),
  slug citext not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'),
  country char(2) not null,
  default_timezone text not null default 'UTC',
  default_locale text not null default 'en-US',
  currency char(3) not null default 'USD',
  data_region text not null check (data_region in ('eu', 'us')),
  status organization_status not null default 'active',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger organizations_updated_at before update on organizations
  for each row execute function set_updated_at();

create table users (
  id uuid primary key default gen_random_uuid(),
  email citext not null unique,
  email_verified_at timestamptz,
  name text not null default '',
  locale text not null default 'en-US',
  timezone text not null default 'UTC',
  is_platform_admin boolean not null default false,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger users_updated_at before update on users
  for each row execute function set_updated_at();

create table facilities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  name text not null,
  code text,
  country char(2),
  address jsonb not null default '{}'::jsonb,
  timezone text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index facilities_org_idx on facilities (organization_id);
create trigger facilities_updated_at before update on facilities
  for each row execute function set_updated_at();

create table departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  facility_id uuid,
  name text not null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, facility_id) references facilities (organization_id, id)
);
create index departments_org_idx on departments (organization_id);
create trigger departments_updated_at before update on departments
  for each row execute function set_updated_at();

create table organization_users (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  user_id uuid not null references users(id),
  status membership_status not null default 'active',
  facility_id uuid,
  department_id uuid,
  invited_by uuid references users(id),
  invited_at timestamptz,
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id),
  unique (organization_id, id),
  foreign key (organization_id, facility_id) references facilities (organization_id, id),
  foreign key (organization_id, department_id) references departments (organization_id, id)
);
create index organization_users_user_idx on organization_users (user_id);
create trigger organization_users_updated_at before update on organization_users
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Roles and permissions (SPEC s.4; matrix in docs/schema.md s.6)
-- ---------------------------------------------------------------------------
create table roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id), -- null = system role
  key text not null,
  name text not null,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  check ((organization_id is null) = is_system)
);
create unique index roles_system_key on roles (key) where organization_id is null;
create unique index roles_org_key on roles (organization_id, key) where organization_id is not null;

create table permissions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  description text not null default ''
);

create table role_permissions (
  role_id uuid not null references roles(id) on delete cascade,
  permission_id uuid not null references permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);

create table user_roles (
  organization_id uuid not null,
  organization_user_id uuid not null,
  role_id uuid not null references roles(id),
  created_at timestamptz not null default now(),
  primary key (organization_user_id, role_id),
  foreign key (organization_id, organization_user_id)
    references organization_users (organization_id, id) on delete cascade
);
create index user_roles_org_idx on user_roles (organization_id);

-- A user role must be a system role or a role of the same organization.
create function check_user_role_org() returns trigger language plpgsql as $$
declare
  r_org uuid;
  r_found boolean;
begin
  -- Runs as the function owner so RLS cannot hide another organization's role from this check.
  select true, organization_id into r_found, r_org from roles where id = new.role_id;
  if r_found is null then
    raise exception 'role % does not exist', new.role_id;
  end if;
  if r_org is not null and r_org <> new.organization_id then
    raise exception 'role % belongs to another organization', new.role_id;
  end if;
  return new;
end $$;
alter function check_user_role_org() security definer set search_path = public;
create trigger user_roles_check_org before insert or update on user_roles
  for each row execute function check_user_role_org();

create table invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  email citext not null,
  role_ids uuid[] not null default '{}',
  token_hash bytea not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  invited_by uuid not null references users(id),
  created_at timestamptz not null default now()
);
create index invitations_org_idx on invitations (organization_id);

-- ---------------------------------------------------------------------------
-- Human-readable numbering: SUP-0001, INC-2026-0001, SCAR-2026-0001 ...
-- ---------------------------------------------------------------------------
create table number_sequences (
  organization_id uuid not null references organizations(id),
  kind text not null,
  year int not null default 0, -- 0 = not year-scoped
  last_value int not null default 0,
  primary key (organization_id, kind, year)
);

create function next_number(p_org uuid, p_kind text, p_year int default null) returns text
language plpgsql as $$
declare
  y int := coalesce(p_year, 0);
  v int;
begin
  insert into number_sequences (organization_id, kind, year, last_value)
  values (p_org, p_kind, y, 1)
  on conflict (organization_id, kind, year)
    do update set last_value = number_sequences.last_value + 1
  returning last_value into v;
  if y = 0 then
    return p_kind || '-' || lpad(v::text, 4, '0');
  end if;
  return p_kind || '-' || y::text || '-' || lpad(v::text, 4, '0');
end $$;

-- ---------------------------------------------------------------------------
-- Audit log: append-only, hash-chained per organization (AC 15)
-- ---------------------------------------------------------------------------
create table audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid references organizations(id), -- null only for platform-level events
  actor_user_id uuid references users(id),
  actor_kind actor_kind not null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before jsonb,
  after jsonb,
  request_id text,
  ip inet,
  user_agent text,
  created_at timestamptz not null default clock_timestamp(),
  prev_hash bytea,
  hash bytea not null
);
create index audit_logs_entity_idx on audit_logs (organization_id, entity_type, entity_id, created_at);
create index audit_logs_org_time_idx on audit_logs (organization_id, created_at);

create function audit_logs_chain() returns trigger language plpgsql as $$
declare
  chain_key bigint := hashtext(coalesce(new.organization_id::text, 'platform'));
begin
  -- Serialise inserts per organization so the chain has no forks.
  perform pg_advisory_xact_lock(chain_key);
  select hash into new.prev_hash from audit_logs
    where organization_id is not distinct from new.organization_id
    order by id desc limit 1;
  new.created_at := clock_timestamp();
  new.hash := digest(
    coalesce(encode(new.prev_hash, 'hex'), '') || '|' ||
    jsonb_build_object(
      'organization_id', new.organization_id, 'actor_user_id', new.actor_user_id,
      'actor_kind', new.actor_kind, 'action', new.action, 'entity_type', new.entity_type,
      'entity_id', new.entity_id, 'before', new.before, 'after', new.after,
      'created_at', new.created_at
    )::text,
    'sha256');
  return new;
end $$;
-- SECURITY DEFINER so the chain lookup sees the previous row regardless of RLS.
alter function audit_logs_chain() security definer set search_path = public;
create trigger audit_logs_chain before insert on audit_logs
  for each row execute function audit_logs_chain();

create function audit_logs_immutable() returns trigger language plpgsql as $$
begin
  raise exception 'audit_logs is append-only';
end $$;
create trigger audit_logs_no_update before update or delete on audit_logs
  for each row execute function audit_logs_immutable();
create trigger audit_logs_no_truncate before truncate on audit_logs
  for each statement execute function audit_logs_immutable();

-- ---------------------------------------------------------------------------
-- Plans and subscriptions (SPEC s.9). Prices and limits are data, not code.
-- ---------------------------------------------------------------------------
create table subscription_plans (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  price_monthly_cents int not null,
  price_annual_cents int not null,
  currency char(3) not null default 'USD',
  limits jsonb not null,
  stripe_price_ids jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger subscription_plans_updated_at before update on subscription_plans
  for each row execute function set_updated_at();

create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references organizations(id),
  plan_id uuid not null references subscription_plans(id),
  status subscription_status not null,
  billing_interval billing_interval not null default 'month',
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  cancel_at timestamptz,
  stripe_customer_id text,
  stripe_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger subscriptions_updated_at before update on subscriptions
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table organizations enable row level security;
alter table organizations force row level security;
create policy org_self on organizations for select to app_user
  using (id = app_org_id() and app_actor_kind() in ('internal', 'supplier'));
create policy org_self_update on organizations for update to app_user
  using (app_is_internal() and id = app_org_id())
  with check (app_is_internal() and id = app_org_id());

alter table users enable row level security;
alter table users force row level security;
-- A user sees themself and members of the current organization.
create policy users_visible on users for select to app_user
  using (
    id = app_user_id()
    or (app_is_internal() and exists (
      select 1 from organization_users ou
      where ou.user_id = users.id and ou.organization_id = app_org_id()))
  );
create policy users_self_update on users for update to app_user
  using (id = app_user_id()) with check (id = app_user_id());

-- Standard internal-only, organization-scoped tables.
do $$
declare t text;
begin
  foreach t in array array['facilities', 'departments', 'organization_users', 'user_roles',
                           'invitations', 'number_sequences', 'subscriptions']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format(
      'create policy org_isolation on %I for all to app_user
         using (app_is_internal() and organization_id = app_org_id())
         with check (app_is_internal() and organization_id = app_org_id())', t);
  end loop;
end $$;

-- Roles: system roles visible to everyone; custom roles only in their org.
alter table roles enable row level security;
alter table roles force row level security;
create policy roles_read on roles for select to app_user
  using (organization_id is null or (app_is_internal() and organization_id = app_org_id()));
create policy roles_write on roles for all to app_user
  using (app_is_internal() and organization_id = app_org_id())
  with check (app_is_internal() and organization_id = app_org_id());

-- Audit log: read your organization's entries; insert only for your organization.
alter table audit_logs enable row level security;
alter table audit_logs force row level security;
create policy audit_read on audit_logs for select to app_user
  using (app_is_internal() and organization_id = app_org_id());
create policy audit_insert on audit_logs for insert to app_user
  with check (organization_id = app_org_id());

-- ---------------------------------------------------------------------------
-- Grants. app_user never gets UPDATE/DELETE on audit_logs.
-- ---------------------------------------------------------------------------
grant usage on schema public to app_user;
grant select, insert, update, delete on
  organizations, users, facilities, departments, organization_users, user_roles,
  invitations, number_sequences, subscriptions, roles
  to app_user;
grant select on permissions, role_permissions, subscription_plans to app_user;
grant select, insert on audit_logs to app_user;
grant execute on function next_number(uuid, text, int) to app_user;
-- Organizations are created by the registration service on the admin connection (audited).
revoke insert, delete on organizations from app_user;

-- ---------------------------------------------------------------------------
-- Reference data (not sample data): system roles, permissions, plans.
-- ---------------------------------------------------------------------------
insert into roles (key, name, is_system) values
  ('org_admin', 'Organization Administrator', true),
  ('quality_manager', 'Quality Manager', true),
  ('quality_officer', 'Quality Officer', true),
  ('procurement_manager', 'Procurement Manager', true);

insert into permissions (key, description) values
  ('org.settings.manage', 'Manage organization settings'),
  ('org.users.manage', 'Invite and remove employees, assign roles'),
  ('org.billing.manage', 'Manage subscription and billing'),
  ('workflow.configure', 'Configure workflows and notification rules'),
  ('supplier.read', 'View suppliers'),
  ('supplier.write', 'Create and edit suppliers, change status'),
  ('incident.create', 'Register supplier quality incidents'),
  ('incident.update', 'Update supplier quality incidents'),
  ('scar.create', 'Create SCAR drafts'),
  ('scar.issue', 'Issue SCARs to suppliers'),
  ('scar.review', 'Review supplier responses'),
  ('scar.close', 'Close SCARs'),
  ('capa.manage', 'Manage CAPAs'),
  ('evaluation.perform', 'Perform supplier evaluations'),
  ('document.upload', 'Upload documents'),
  ('document.approve', 'Approve documents'),
  ('report.view', 'View reports and dashboards'),
  ('report.export', 'Export reports');

insert into role_permissions (role_id, permission_id)
select r.id, p.id from roles r join permissions p on (
  (r.key = 'org_admin' and p.key in (
    'org.settings.manage', 'org.users.manage', 'org.billing.manage', 'workflow.configure',
    'supplier.read', 'supplier.write', 'incident.create', 'incident.update', 'scar.create',
    'scar.issue', 'capa.manage', 'document.upload', 'report.view', 'report.export'))
  or (r.key = 'quality_manager' and p.key in (
    'supplier.read', 'supplier.write', 'incident.create', 'incident.update', 'scar.create',
    'scar.issue', 'scar.review', 'scar.close', 'capa.manage', 'evaluation.perform',
    'document.upload', 'document.approve', 'report.view', 'report.export'))
  or (r.key = 'quality_officer' and p.key in (
    'supplier.read', 'incident.create', 'incident.update', 'capa.manage',
    'document.upload', 'report.view', 'report.export'))
  or (r.key = 'procurement_manager' and p.key in (
    'supplier.read', 'evaluation.perform', 'document.upload', 'report.view', 'report.export'))
) where r.organization_id is null;

insert into subscription_plans (key, name, price_monthly_cents, price_annual_cents, limits, sort_order) values
  ('starter', 'Starter', 4900, 49000,
   '{"max_suppliers": 10, "max_internal_users": null, "max_facilities": 1, "supplier_portal": false, "document_management": false, "api_access": false}', 1),
  ('growth', 'Growth', 12900, 129000,
   '{"max_suppliers": 100, "max_internal_users": null, "max_facilities": 1, "supplier_portal": true, "document_management": true, "api_access": false}', 2),
  ('enterprise', 'Enterprise', 29900, 299000,
   '{"max_suppliers": null, "max_internal_users": null, "max_facilities": null, "supplier_portal": true, "document_management": true, "api_access": true}', 3);
