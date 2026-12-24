-- Slice 2.2.7 (#62): test places in Bukidnon and the is_test flag.
-- Run with `npx supabase test db`. One transaction, rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

-- ── Fixtures (as the owner, which bypasses RLS) ───────────────────────────────
insert into public.users (id, display_name, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Admin', 'active');
insert into public.user_identities (provider, external_id, user_id) values
  ('clerk', 'user_admin', '00000000-0000-0000-0000-0000000000a1');
insert into public.user_roles (user_id, role, barangay_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', null);

create function pg_temp.as_user(claims jsonb) returns void language sql as $$
  select set_config('request.jwt.claims', claims::text, true);
  select set_config('role', 'authenticated', true);
$$;
create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  select set_config('role', 'anon', true);
$$;
create function pg_temp.as_owner() returns void language sql as $$
  select set_config('role', 'postgres', true);
  select set_config('request.jwt.claims', '', true);
$$;
grant execute on function pg_temp.as_user(jsonb), pg_temp.as_anon(), pg_temp.as_owner() to anon, authenticated;

-- ── The places ────────────────────────────────────────────────────────────────
select is(
  (select p.name || ' / ' || r.name from public.provinces p join public.regions r on r.id = p.region_id
   where p.psgc_code = '1001300000'),
  'Bukidnon / Region X (Northern Mindanao)', 'Bukidnon (real PSGC code) belongs to Region X');
select is(
  (select count(*)::int from public.cities c join public.provinces p on p.id = c.province_id where p.psgc_code = '1001300000'),
  1, 'Bukidnon has exactly one city or municipality loaded');
select is(
  (select c.name || ' ' || c.psgc_code || ' ' || c.kind || ' ' || c.is_test from public.cities c
   join public.provinces p on p.id = c.province_id where p.psgc_code = '1001300000'),
  'Bagong Pag-asa-Test 9901301000 municipality true', 'it is the invented test municipality, fake code, is_test');
select is(
  (select count(*)::int from public.barangays b join public.cities c on c.id = b.city_id
   join public.provinces p on p.id = c.province_id where p.psgc_code = '1001300000'),
  1, 'Bukidnon has exactly one barangay loaded');
select is(
  (select b.name || ' ' || b.psgc_code || ' ' || b.is_test from public.barangays b where b.psgc_code = '9901301001'),
  'Masagana-Test 9901301001 true', 'it is the invented test barangay, fake code, is_test');
select is(
  (select b.search_name from public.barangays b where b.psgc_code = '9901301001'),
  'masagana-test', 'the test barangay has its search name');

-- ── The flag: only the invented places ────────────────────────────────────────
select is((select count(*)::int from public.cities where is_test), 1, 'one test city or municipality in all');
select is((select count(*)::int from public.barangays where is_test), 1, 'one test barangay in all');
select is(
  (select count(*)::int from public.cities where is_test <> (psgc_code like '99%')),
  0, 'a city is test exactly when its code starts with 99');
select is(
  (select count(*)::int from public.barangays where is_test <> (psgc_code like '99%')),
  0, 'a barangay is test exactly when its code starts with 99');
select is(
  (select count(*)::int from public.barangays b join public.cities c on c.id = b.city_id
   join public.provinces p on p.id = c.province_id where p.psgc_code = '1606700000' and not b.is_test),
  335, 'Surigao del Norte is unchanged: 335 real barangays');

-- ── Read access unchanged: everyone reads, nobody writes ──────────────────────
select pg_temp.as_anon();
select is((select is_test from public.barangays where psgc_code = '9901301001'), true, 'anon reads the flag');
select throws_ok($$update public.barangays set is_test = false where psgc_code = '9901301001'$$,
  '42501', null, 'anon cannot change the flag');
select throws_ok($$insert into public.barangays (psgc_code, name, city_id, is_test)
  select '9901301002', 'Another-Test', city_id, true from public.barangays where psgc_code = '9901301001'$$,
  '42501', null, 'anon cannot add a place');
-- A signed-in user with no role (a resident, later): reads, never writes.
select pg_temp.as_user('{"sub":"user_nobody","fva":[0,0],"sts":"active"}');
select is((select is_test from public.cities where psgc_code = '9901301000'), true, 'a signed-in user reads the flag');
select throws_ok($$delete from public.barangays where psgc_code = '9901301001'$$,
  '42501', null, 'a signed-in user cannot delete a place');
select throws_ok($$insert into public.cities (psgc_code, name, kind, province_id, is_test)
  select '9901302000', 'Other-Test', 'municipality', province_id, true from public.cities where psgc_code = '9901301000'$$,
  '42501', null, 'a signed-in user cannot add a place');
select throws_ok($$select * from public.admin_invite_barangays('1001300000')$$, '42501', null,
  'a signed-in user who is not an admin cannot list the picker');
select pg_temp.as_user('{"sub":"user_admin","fva":[0,0],"sts":"active"}');
select throws_ok($$update public.cities set is_test = false where psgc_code = '9901301000'$$,
  '42501', null, 'not even an admin changes the flag outside a migration');

-- ── The admin list and the picker carry the flag ──────────────────────────────
select is(
  (select barangay_name || ' ' || city_name || ' ' || province_name || ' ' || is_test || ' ' || total_count
   from public.admin_list_barangays(1, '1001300000', null, null)),
  'Masagana-Test Bagong Pag-asa-Test Bukidnon true 1', 'the admin list filters by Bukidnon and marks the test barangay');
select is(
  (select count(*)::int from public.admin_list_barangays(1, '1606700000', null, null) where is_test),
  0, 'no Surigao del Norte row is marked test');
select is(
  (select barangay_name || ' ' || city_name || ' ' || state || ' ' || is_test
   from public.admin_invite_barangays('1001300000')),
  'Masagana-Test Bagong Pag-asa-Test no_captain true', 'the invite picker lists the test barangay, marked test');
select pg_temp.as_anon();
select throws_ok($$select * from public.admin_invite_barangays('1001300000')$$, '42501', null,
  'anon still cannot list the picker');

select pg_temp.as_owner();
select * from finish();
rollback;
