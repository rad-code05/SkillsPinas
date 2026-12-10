-- Story 1.2 (#11): places data, read access for everyone, and role scope on user_roles.
-- Run with `npx supabase test db`. One transaction, rolled back at the end.
-- Expected counts come from PSA PSGC as of 30 September 2026 (docs/data/places.md);
-- a new publication that changes them must update this file in the same PR.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

create function pg_temp.as_owner() returns void language sql as $$
  select set_config('role', 'postgres', true);
  select set_config('request.jwt.claims', '', true);
$$;
grant execute on function pg_temp.as_owner() to anon, authenticated;

-- ── Row counts match the PSGC publication for Surigao del Norte ───────────────
select is((select count(*)::int from public.regions), 1, 'one region');
select is((select name from public.regions where psgc_code = '1600000000'), 'Region XIII (Caraga)', 'the region is Caraga');
select is((select count(*)::int from public.provinces), 1, 'one province');
select is(
  (select p.name from public.provinces p join public.regions r on r.id = p.region_id where p.psgc_code = '1606700000'),
  'Surigao del Norte', 'Surigao del Norte belongs to Caraga');
select is((select count(*)::int from public.cities where kind = 'city'), 1, 'one city');
select is((select count(*)::int from public.cities where kind = 'municipality'), 20, 'twenty municipalities');
select is(
  (select count(*)::int from public.barangays b
   join public.cities c on c.id = b.city_id
   join public.provinces p on p.id = c.province_id
   where p.psgc_code = '1606700000'),
  335, '335 barangays in Surigao del Norte');
select is(
  (select count(*)::int from public.barangays b join public.cities c on c.id = b.city_id
   where c.psgc_code = '1606724000'),
  (select count(*)::int from public.barangays where psgc_code like '1606724%'),
  'every City of Surigao barangay code sits under the city');

-- ── Official names kept exactly ───────────────────────────────────────────────
select is((select name from public.cities where psgc_code = '1606724000'), 'City of Surigao', 'the city keeps its official name');
select is((select kind::text from public.cities where psgc_code = '1606724000'), 'city', 'City of Surigao is a city');
select is((select name from public.barangays where psgc_code = '1606707013'), 'Osmeña', 'ñ is kept (Osmeña, Dapa)');
select is((select name from public.barangays where psgc_code = '1606720011'), 'Santo Niño', 'ñ is kept (Santo Niño, San Isidro)');
select is((select name from public.barangays where psgc_code = '1606707002'), 'Barangay 1', 'trailing spaces from the spreadsheet are trimmed');

-- ── Search name: lowercase, no accents ────────────────────────────────────────
select is((select search_name from public.barangays where psgc_code = '1606707013'), 'osmena', 'search_name drops the tilde');
select is(
  (select count(*)::int from public.barangays where search_name ~ '[^\x01-\x7f]'),
  0, 'no loaded barangay keeps a non-ASCII letter in search_name (extend translate() if this fails)');

-- ── Access: everyone reads, nobody writes ─────────────────────────────────────
select is(
  (select count(*)::int from pg_tables
   where schemaname = 'public' and tablename in ('regions', 'provinces', 'cities', 'barangays') and rowsecurity),
  4, 'row-level security is on for all four places tables');
select results_eq(
  $$select grantee::text collate "C", table_name::text collate "C",
           string_agg(privilege_type::text, ',' order by privilege_type) collate "C"
    from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('anon', 'authenticated')
      and table_name in ('regions', 'provinces', 'cities', 'barangays')
    group by grantee, table_name order by grantee, table_name$$,
  $$values ('anon' collate "C", 'barangays' collate "C", 'SELECT' collate "C"),
           ('anon', 'cities', 'SELECT'), ('anon', 'provinces', 'SELECT'), ('anon', 'regions', 'SELECT'),
           ('authenticated', 'barangays', 'SELECT'), ('authenticated', 'cities', 'SELECT'),
           ('authenticated', 'provinces', 'SELECT'), ('authenticated', 'regions', 'SELECT')$$,
  'anon and signed-in users have SELECT only on the places tables');

set local role anon;
select is((select count(*)::int from public.barangays), 335, 'a visitor (anon) reads every barangay');
select is((select count(*)::int from public.cities), 21, 'a visitor reads every city and municipality');
select throws_ok($$insert into public.regions (psgc_code, name) values ('9900000000', 'Fake')$$,
  '42501', null, 'a visitor cannot add a region');
select throws_ok($$update public.barangays set name = 'Renamed'$$,
  '42501', null, 'a visitor cannot rename barangays');
select pg_temp.as_owner();

select set_config('request.jwt.claims', '{"sub":"someone","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.provinces), 1, 'a signed-in user reads provinces');
select throws_ok($$delete from public.barangays$$, '42501', null, 'a signed-in user cannot delete barangays');
select throws_ok($$insert into public.cities (psgc_code, name, kind, province_id)
  select '1606799000', 'Fake', 'city', id from public.provinces limit 1$$,
  '42501', null, 'a signed-in user cannot add a city');
select pg_temp.as_owner();

-- ── Role scope on user_roles ──────────────────────────────────────────────────
insert into public.users (id, display_name) values
  ('00000000-0000-0000-0000-0000000000d1', 'Test Captain'),
  ('00000000-0000-0000-0000-0000000000d2', 'Test Mayor'),
  ('00000000-0000-0000-0000-0000000000d3', 'Test Admin');

select lives_ok(
  $$insert into public.user_roles (user_id, role, barangay_id)
    select '00000000-0000-0000-0000-0000000000d1', 'captain', id from public.barangays where psgc_code = '1606724048'$$,
  'a captain holds the role for one barangay');
select lives_ok(
  $$insert into public.user_roles (user_id, role, barangay_id)
    select '00000000-0000-0000-0000-0000000000d1', 'captain', id from public.barangays where psgc_code = '1606724068'$$,
  'the same person can be captain of another barangay (one row each)');
select throws_ok(
  $$insert into public.user_roles (user_id, role, barangay_id)
    select '00000000-0000-0000-0000-0000000000d1', 'captain', id from public.barangays where psgc_code = '1606724048'$$,
  '23505', null, 'the same captain role for the same barangay cannot be added twice');
select throws_ok(
  $$insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d1', 'captain')$$,
  '23514', null, 'a captain needs a barangay');
select lives_ok(
  $$insert into public.user_roles (user_id, role, city_id)
    select '00000000-0000-0000-0000-0000000000d2', 'mayor', id from public.cities where psgc_code = '1606724000'$$,
  'a mayor holds the role for one city');
select throws_ok(
  $$insert into public.user_roles (user_id, role, barangay_id)
    select '00000000-0000-0000-0000-0000000000d2', 'mayor', id from public.barangays limit 1$$,
  '23514', null, 'a mayor is scoped to a city, not a barangay');
select lives_ok(
  $$insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d3', 'admin')$$,
  'an admin has no scope');
select throws_ok(
  $$insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d3', 'admin')$$,
  '23505', null, 'an unscoped role cannot be held twice (nulls not distinct)');
select throws_ok(
  $$insert into public.user_roles (user_id, role, city_id)
    select '00000000-0000-0000-0000-0000000000d3', 'resident', id from public.cities limit 1$$,
  '23514', null, 'roles other than captain and mayor take no scope');
select throws_ok(
  $$delete from public.barangays where psgc_code = '1606724048'$$,
  '23503', null, 'a barangay with a captain cannot be deleted');

select * from finish();
rollback;
