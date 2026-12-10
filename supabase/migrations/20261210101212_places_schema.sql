-- Story 1.2 (#11): places (region → province → city/municipality → barangay) and
-- the role scope columns on user_roles (moved here from story 1.1).
--
-- Rules:
-- - Names come from the PSA PSGC publication, kept exactly (accents and ñ included).
--   The data itself is loaded by the generated migration that follows this one
--   (scripts/psgc/psgc_to_migration.py; source and counts in docs/data/places.md).
-- - Everyone (anon and signed in) may read places; nobody writes except migrations.
-- - search_name is the name in lowercase without accents, for accent-insensitive
--   search. translate() covers every accented letter in Philippine place names; a
--   pgTAP test fails if a loaded name still has a non-ASCII letter after it.
--   src/server/places/normalize.ts applies the same rule to the search text.

-- ── Tables ────────────────────────────────────────────────────────────────────
create table public.regions (
  id uuid primary key default gen_random_uuid(),
  psgc_code char(10) not null unique check (psgc_code ~ '^[0-9]{10}$'),
  name text not null check (name = btrim(name) and name <> '')
);
comment on table public.regions is 'PSA PSGC regions. Loaded by migrations only.';

create table public.provinces (
  id uuid primary key default gen_random_uuid(),
  psgc_code char(10) not null unique check (psgc_code ~ '^[0-9]{10}$'),
  name text not null check (name = btrim(name) and name <> ''),
  region_id uuid not null references public.regions (id) on delete restrict
);
create index provinces_region_id_idx on public.provinces (region_id);
comment on table public.provinces is 'PSA PSGC provinces. Loaded by migrations only.';

create type public.city_kind as enum ('city', 'municipality');

create table public.cities (
  id uuid primary key default gen_random_uuid(),
  psgc_code char(10) not null unique check (psgc_code ~ '^[0-9]{10}$'),
  name text not null check (name = btrim(name) and name <> ''),
  kind public.city_kind not null,
  province_id uuid not null references public.provinces (id) on delete restrict
);
create index cities_province_id_idx on public.cities (province_id);
comment on table public.cities is 'PSA PSGC cities and municipalities. Loaded by migrations only.';

create table public.barangays (
  id uuid primary key default gen_random_uuid(),
  psgc_code char(10) not null unique check (psgc_code ~ '^[0-9]{10}$'),
  name text not null check (name = btrim(name) and name <> ''),
  city_id uuid not null references public.cities (id) on delete restrict,
  search_name text generated always as (lower(translate(name,
    'ÁÀÂÄÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑáàâäãéèêëíìîïóòôöõúùûüñ',
    'AAAAAEEEEIIIIOOOOOUUUUNaaaaaeeeeiiiiooooouuuun'))) stored
);
create index barangays_city_id_idx on public.barangays (city_id);
comment on table public.barangays is 'PSA PSGC barangays. Loaded by migrations only.';
comment on column public.barangays.search_name is 'Lowercase name without accents, for search. Same rule as src/server/places/normalize.ts.';

alter table public.regions enable row level security;
alter table public.provinces enable row level security;
alter table public.cities enable row level security;
alter table public.barangays enable row level security;

-- ── Grants and policies ───────────────────────────────────────────────────────
-- Public reference data: read-only for everyone, explicit whatever the defaults are.
revoke all on public.regions, public.provinces, public.cities, public.barangays
  from anon, authenticated, service_role;
grant select on public.regions, public.provinces, public.cities, public.barangays
  to anon, authenticated;

create policy "regions: everyone reads" on public.regions
  for select to anon, authenticated using (true);
create policy "provinces: everyone reads" on public.provinces
  for select to anon, authenticated using (true);
create policy "cities: everyone reads" on public.cities
  for select to anon, authenticated using (true);
create policy "barangays: everyone reads" on public.barangays
  for select to anon, authenticated using (true);

-- ── Role scope on user_roles ──────────────────────────────────────────────────
-- A captain holds the role for one barangay, a mayor for one city; every other
-- role has no scope. (A worker's barangay lives on the worker profile, Phase 3.)
alter table public.user_roles
  add column barangay_id uuid references public.barangays (id) on delete restrict,
  add column city_id uuid references public.cities (id) on delete restrict,
  add constraint user_roles_scope_check check (
    case role
      when 'captain' then barangay_id is not null and city_id is null
      when 'mayor' then city_id is not null and barangay_id is null
      else barangay_id is null and city_id is null
    end
  );
create index user_roles_barangay_id_idx on public.user_roles (barangay_id);
create index user_roles_city_id_idx on public.user_roles (city_id);

-- One row per user, role and scope. NULLS NOT DISTINCT: an unscoped role (admin)
-- can still be held only once.
alter table public.user_roles drop constraint user_roles_user_id_role_key;
alter table public.user_roles
  add constraint user_roles_user_role_scope_key
  unique nulls not distinct (user_id, role, barangay_id, city_id);
comment on table public.user_roles is 'Who holds which role, and for which barangay (captain) or city (mayor). Written by migrations or the bootstrap script only in Phase 1.';
