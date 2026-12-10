-- Story 1.1 (#10): users, sign-in identities, roles, and the RLS helpers.
--
-- Rules (docs/phases/phase-1.md §4):
-- - Our own users.id is the key everywhere; the sign-in provider's id (Clerk today)
--   lives only in user_identities, so a later switch is one new provider value.
-- - RLS on every table. Clients may only SELECT, and only their own rows; admins
--   read everything. No client inserts, updates or deletes in Phase 1.
-- - Admin access also needs a verified second factor and a finished session in the
--   token itself, so an app bug can't hand admin data to a half-signed-in user.
-- - Role scope columns (barangay_id, city_id) arrive in story 1.2 with the places tables.

-- ── Default privileges ────────────────────────────────────────────────────────
-- The hosted project was created with "Grant API access to new tables
-- automatically" off. Do the same here so local and hosted behave alike: nothing
-- new in public is reachable by the Data API roles until a migration grants it.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated;
-- Global, on purpose: every new function (any schema) needs an explicit GRANT EXECUTE.
alter default privileges for role postgres
  revoke execute on functions from public;

-- ── Types ─────────────────────────────────────────────────────────────────────
-- All five agreed roles now: each later enum change would cost a migration.
create type public.app_role as enum ('resident', 'worker', 'captain', 'mayor', 'admin');
create type public.user_status as enum ('active', 'disabled');

-- ── Tables ────────────────────────────────────────────────────────────────────
create table public.users (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (display_name = btrim(display_name) and char_length(display_name) between 1 and 80),
  status public.user_status not null default 'active',
  created_at timestamptz not null default now()
);
comment on table public.users is 'One row per person. Our id is the key everywhere; no sign-in provider ids here.';

create table public.user_identities (
  provider text not null check (provider in ('clerk')),
  external_id text not null check (char_length(external_id) between 1 and 255),
  user_id uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (provider, external_id)
);
create index user_identities_user_id_idx on public.user_identities (user_id);
comment on table public.user_identities is 'Links a sign-in provider account (Clerk user id) to our user. Internal; never shown.';

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references public.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  unique (user_id, role)
);
create index user_roles_granted_by_idx on public.user_roles (granted_by);
comment on table public.user_roles is 'Who holds which role. Written by migrations or the bootstrap script only in Phase 1.';

alter table public.users enable row level security;
alter table public.user_identities enable row level security;
alter table public.user_roles enable row level security;

-- ── Private helper schema ─────────────────────────────────────────────────────
-- Not in the Data API's exposed schemas, so these can't be called over HTTP.
-- security definer + empty search_path: they read the tables above as the owner
-- (no RLS recursion) and can't be tricked by objects in other schemas.
create schema app;
revoke all on schema app from public;

-- Our user id for the signed-in session, or null (no token, unknown or disabled user).
create function app.current_user_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ui.user_id
  from public.user_identities ui
  join public.users u on u.id = ui.user_id
  where ui.provider = 'clerk'
    and ui.external_id = (auth.jwt() ->> 'sub')
    and u.status = 'active'
$$;

create function app.has_role(wanted public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles r
    where r.user_id = app.current_user_id()
      and r.role = wanted
  )
$$;

-- Clerk's fva claim is [minutes since first factor, minutes since second factor];
-- -1 means the second factor was never verified. Anything malformed counts as no.
create function app.second_factor_verified()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(auth.jwt() -> 'fva') = 'array'
      and jsonb_typeof(auth.jwt() -> 'fva' -> 1) = 'number'
      and (auth.jwt() -> 'fva' ->> 1)::numeric >= 0,
    false
  )
$$;

-- Clerk sets sts = 'pending' while the session still has a task to finish (for
-- example "set up 2-step"); a pending session is not signed in for our purposes.
-- A missing sts counts as active: safe, because a session still setting up 2-step
-- also has fva[1] = -1, which second_factor_verified() rejects on its own.
create function app.session_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'sts', 'active') <> 'pending'
$$;

create function app.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.has_role('admin')
    and app.second_factor_verified()
    and app.session_active()
$$;

-- Policies run these as the querying role, so signed-in users need to reach them.
grant usage on schema app to authenticated;
revoke all on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated;

-- ── Grants and policies ───────────────────────────────────────────────────────
-- Explicit, whatever the project defaults are: read-only for signed-in users,
-- nothing for anon. Writes happen as the table owner (migrations, bootstrap).
revoke all on public.users, public.user_identities, public.user_roles from anon, authenticated, service_role;
grant select on public.users, public.user_identities, public.user_roles to authenticated;
-- The secret (service-role) key bypasses RLS; only the one-off admin bootstrap
-- script uses it (story 1.3), never the app. Same grants locally and hosted.
grant select, insert, update, delete on public.users, public.user_identities, public.user_roles to service_role;

-- (select ...) lets Postgres evaluate each helper once per query, not per row.
create policy "users: read own row, admins read all"
  on public.users for select to authenticated
  using (id = (select app.current_user_id()) or (select app.is_admin()));

create policy "user_identities: read own, admins read all"
  on public.user_identities for select to authenticated
  using (user_id = (select app.current_user_id()) or (select app.is_admin()));

create policy "user_roles: read own, admins read all"
  on public.user_roles for select to authenticated
  using (user_id = (select app.current_user_id()) or (select app.is_admin()));
