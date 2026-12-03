-- Entorno aislado local (PostgreSQL 16, datos sintéticos). Réplica reducida de orders/clients/RLS de Gestcopy.
create role authenticated nologin;
create role anon nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated;
grant usage on schema public to authenticated;

create table public.tenants (id uuid primary key default gen_random_uuid(), slug text not null, active boolean not null default true);
create table public.memberships (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id), user_id uuid not null, role text not null default 'member', active boolean not null default true);
create index memberships_user_idx on public.memberships(user_id, tenant_id);
create unique index memberships_tenant_user_uidx on public.memberships(tenant_id, user_id);

create table public.clients (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, name text not null, company_name text, contact_name text,
  email text, phone text, tax_id text, notes text, active boolean not null default true, customer_type_id uuid,
  metadata jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index clients_company_name_trgm_idx on public.clients using gin (lower(company_name) gin_trgm_ops);
create index clients_contact_name_trgm_idx on public.clients using gin (lower(contact_name) gin_trgm_ops);
create index clients_email_trgm_idx on public.clients using gin (lower(email) gin_trgm_ops);
create index clients_name_trgm_idx on public.clients using gin (lower(name) gin_trgm_ops);
create index clients_phone_trgm_idx on public.clients using gin (phone gin_trgm_ops);
create index clients_tenant_active_idx on public.clients (tenant_id, active);
create index clients_tenant_name_idx on public.clients (tenant_id, name);

create table public.orders (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, reference text not null, title text not null, description text,
  client_id uuid, service_id uuid, assigned_team_member_id uuid, status_id uuid not null, priority text not null default 'normal',
  received_at timestamptz not null default now(), due_at timestamptz, notes text,
  requirements_override jsonb not null default '{}', metadata jsonb not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz,
  constraint orders_tenant_id_id_unique unique (tenant_id, id), constraint orders_unique_reference unique (tenant_id, reference)
);
create index orders_client_idx on public.orders (tenant_id, client_id);
create index orders_created_at_idx on public.orders (tenant_id, created_at desc);
create index orders_due_at_idx on public.orders (tenant_id, due_at) where due_at is not null;
create index orders_status_idx on public.orders (tenant_id, status_id);

create function public.is_active_tenant_member(target_tenant_id uuid) returns boolean language sql stable security definer set search_path to '' as
$f$ select exists (select 1 from public.memberships m join public.tenants t on t.id = m.tenant_id where m.tenant_id = target_tenant_id and m.user_id = auth.uid() and m.active = true and t.active = true); $f$;
create function public.is_tenant_member(target_tenant_id uuid) returns boolean language sql stable security definer set search_path to '' as
$f$ select public.is_active_tenant_member(target_tenant_id); $f$;
revoke all on function public.is_active_tenant_member(uuid), public.is_tenant_member(uuid) from public;
grant execute on function public.is_active_tenant_member(uuid), public.is_tenant_member(uuid) to authenticated;

alter table public.orders enable row level security;
alter table public.clients enable row level security;
create policy orders_select_member on public.orders for select to authenticated using (public.is_tenant_member(tenant_id));
create policy clients_select_member on public.clients for select to authenticated using (public.is_tenant_member(tenant_id));
grant select on public.orders, public.clients to authenticated;
grant select on public.memberships, public.tenants to authenticated; -- solo para las pruebas (no se usa bajo RLS)

-- Propuesta #218 (candidata, NO aplicada en entornos reales)
create function public.active_tenant_ids() returns uuid[] language sql stable security definer set search_path to '' as
$f$ select coalesce(array_agg(m.tenant_id), '{}') from public.memberships m join public.tenants x on x.id = m.tenant_id where m.user_id = auth.uid() and m.active = true and x.active = true $f$;
revoke all on function public.active_tenant_ids() from public;
grant execute on function public.active_tenant_ids() to authenticated;
