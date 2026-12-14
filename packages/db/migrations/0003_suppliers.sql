-- 0003 Suppliers (Module 2 core, milestone M3): suppliers, contacts, categories, status history,
-- automatic SUP-0001 numbering and plan supplier limits enforced in the database (AC 3, AC 14).

create type supplier_status as enum (
  'pending_approval', 'approved', 'conditional_approval', 'under_evaluation', 'suspended', 'disqualified'
);
create type risk_class as enum ('low', 'medium', 'high', 'critical');

-- ---------------------------------------------------------------------------
-- Categories: system defaults (organization_id null) plus each organization's own.
-- ---------------------------------------------------------------------------
create table supplier_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id),
  name text not null check (length(trim(name)) between 1 and 100),
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index supplier_categories_system_name on supplier_categories (lower(name)) where organization_id is null;
create unique index supplier_categories_org_name on supplier_categories (organization_id, lower(name)) where organization_id is not null;

insert into supplier_categories (name) values
  ('Raw materials'), ('Packaging'), ('Labels and printed materials'), ('Components'), ('Chemicals'),
  ('Contract manufacturing'), ('Laboratory and testing'), ('Logistics'), ('Services'), ('Other');

-- ---------------------------------------------------------------------------
-- Suppliers
-- ---------------------------------------------------------------------------
create table suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  number text not null,
  name text not null check (length(trim(name)) between 1 and 200),
  country char(2) not null,
  address jsonb not null default '{}'::jsonb,
  phone text,
  email citext,
  website text,
  category_id uuid references supplier_categories(id),
  products_services text,
  approval_status supplier_status not null default 'pending_approval',
  risk_class risk_class,
  initial_qualification_date date,
  last_evaluation_date date,
  next_evaluation_date date,
  -- Performance score: null until it can be computed from recorded data (never defaulted).
  current_score numeric(5, 2) check (current_score between 0 and 100),
  current_score_class text,
  score_computed_at timestamptz,
  created_by uuid references users(id),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, number)
);
create index suppliers_org_status_idx on suppliers (organization_id, approval_status) where archived_at is null;
create index suppliers_org_name_idx on suppliers (organization_id, lower(name));
create index suppliers_org_next_eval_idx on suppliers (organization_id, next_evaluation_date) where archived_at is null;
create trigger suppliers_updated_at before update on suppliers
  for each row execute function set_updated_at();

-- One active supplier per name within an organization, to prevent accidental duplicates.
create unique index suppliers_org_unique_name on suppliers (organization_id, lower(trim(name))) where archived_at is null;

create function suppliers_assign_number() returns trigger language plpgsql as $$
begin
  if new.number is null or new.number = '' then
    new.number := next_number(new.organization_id, 'SUP');
  end if;
  return new;
end $$;
create trigger suppliers_assign_number before insert on suppliers
  for each row execute function suppliers_assign_number();

-- Plan limit: counted under a per-organization lock so concurrent inserts cannot exceed it.
create function suppliers_enforce_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_limit int;
  v_count int;
begin
  if tg_op = 'UPDATE' and not (old.archived_at is not null and new.archived_at is null) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('supplier-limit:' || new.organization_id::text));
  select (p.limits ->> 'max_suppliers')::int into v_limit
  from subscriptions s join subscription_plans p on p.id = s.plan_id
  where s.organization_id = new.organization_id;
  if v_limit is null then
    return new;
  end if;
  select count(*) into v_count from suppliers
  where organization_id = new.organization_id and archived_at is null and id <> new.id;
  if v_count >= v_limit then
    raise exception 'supplier_limit_reached'
      using errcode = 'P0001', detail = v_limit::text, hint = 'Upgrade the plan to add more suppliers.';
  end if;
  return new;
end $$;
create trigger suppliers_enforce_limit before insert or update of archived_at on suppliers
  for each row execute function suppliers_enforce_limit();

-- ---------------------------------------------------------------------------
-- Contacts and status history
-- ---------------------------------------------------------------------------
create table supplier_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  supplier_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 200),
  email citext,
  phone text,
  job_title text,
  is_primary boolean not null default false,
  portal_user_id uuid references users(id),
  portal_access text not null default 'none' check (portal_access in ('none', 'invited', 'active', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, supplier_id) references suppliers (organization_id, id) on delete cascade
);
create index supplier_contacts_supplier_idx on supplier_contacts (organization_id, supplier_id);
create unique index supplier_contacts_one_primary on supplier_contacts (supplier_id) where is_primary;
create trigger supplier_contacts_updated_at before update on supplier_contacts
  for each row execute function set_updated_at();

create table supplier_status_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  supplier_id uuid not null,
  from_status supplier_status,
  to_status supplier_status not null,
  reason text,
  changed_by uuid references users(id),
  changed_at timestamptz not null default now(),
  foreign key (organization_id, supplier_id) references suppliers (organization_id, id) on delete cascade
);
create index supplier_status_history_supplier_idx on supplier_status_history (organization_id, supplier_id, changed_at);

-- ---------------------------------------------------------------------------
-- Row Level Security and grants
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['suppliers', 'supplier_contacts', 'supplier_status_history'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format(
      'create policy org_isolation on %I for all to app_user
         using (app_is_internal() and organization_id = app_org_id())
         with check (app_is_internal() and organization_id = app_org_id())', t);
  end loop;
end $$;

-- Suppliers may read their own company's name (supplier portal, milestone M6).
create policy supplier_self_read on suppliers for select to app_user
  using (app_actor_kind() = 'supplier' and organization_id = app_org_id() and id = app_supplier_id());

alter table supplier_categories enable row level security;
alter table supplier_categories force row level security;
create policy categories_read on supplier_categories for select to app_user
  using (organization_id is null or (app_is_internal() and organization_id = app_org_id()));
create policy categories_write on supplier_categories for all to app_user
  using (app_is_internal() and organization_id = app_org_id())
  with check (app_is_internal() and organization_id = app_org_id());

grant select, insert, update on suppliers, supplier_contacts, supplier_categories to app_user;
grant delete on supplier_contacts to app_user;
grant select, insert on supplier_status_history to app_user;
-- Suppliers are archived, never deleted: their quality history must stay traceable.
