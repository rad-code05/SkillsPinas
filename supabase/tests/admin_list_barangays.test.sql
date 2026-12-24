-- Slice 1.6.0 (story 1.6, #15): public.admin_list_barangays, admin-only paging.
-- Run with `npx supabase test db`. One transaction, rolled back at the end.
-- Counts come from PSA PSGC as of 30 September 2026 (docs/data/places.md).
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

-- ── Fixtures (as the owner, which bypasses RLS) ───────────────────────────────
insert into public.users (id, display_name, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Admin', 'active'),
  ('00000000-0000-0000-0000-0000000000a2', 'Disabled Admin', 'disabled'),
  ('00000000-0000-0000-0000-0000000000b1', 'Test Resident', 'active'),
  ('00000000-0000-0000-0000-0000000000c1', 'Test Captain', 'active');
insert into public.user_identities (provider, external_id, user_id) values
  ('clerk', 'user_admin', '00000000-0000-0000-0000-0000000000a1'),
  ('clerk', 'user_admin_off', '00000000-0000-0000-0000-0000000000a2'),
  ('clerk', 'user_resident', '00000000-0000-0000-0000-0000000000b1'),
  ('clerk', 'user_captain', '00000000-0000-0000-0000-0000000000c1');
insert into public.user_roles (user_id, role, barangay_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', null),
  ('00000000-0000-0000-0000-0000000000a2', 'admin', null),
  ('00000000-0000-0000-0000-0000000000b1', 'resident', null),
  ('00000000-0000-0000-0000-0000000000c1', 'captain',
   (select id from public.barangays where psgc_code like '1606724%' order by psgc_code limit 1));

-- Act as a signed-in Clerk session with the given claims, or as anon.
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

-- ── Structure ─────────────────────────────────────────────────────────────────
select has_function('public', 'admin_list_barangays', array['integer', 'text', 'text', 'text'],
  'admin_list_barangays(page, province, city, search) exists');
select ok(
  (select not p.prosecdef and p.proconfig = array['search_path=""']
   from pg_proc p where p.oid = 'public.admin_list_barangays(integer, text, text, text)'::regprocedure),
  'it is security invoker with an empty search_path');
select ok(not has_function_privilege('anon', 'public.admin_list_barangays(integer, text, text, text)', 'execute'),
  'anon cannot run it');
select ok(has_function_privilege('authenticated', 'public.admin_list_barangays(integer, text, text, text)', 'execute'),
  'signed-in users can run it (the function itself checks for an admin)');

-- ── An admin with 2-step and an active session ───────────────────────────────
select pg_temp.as_user('{"sub":"user_admin","fva":[0,0],"sts":"active"}');

-- All barangays: Surigao del Norte's 335 plus the test barangay Masagana-Test (slice 2.2.7).
select is((select total_count from public.admin_list_barangays(1) limit 1), 336::bigint,
  'the total is all 336 barangays (335 real, 1 test)');
select is((select count(*)::int from public.admin_list_barangays(1)), 50, 'page 1 has 50 rows');
select is((select count(*)::int from public.admin_list_barangays(7)), 36, 'page 7, the last, has 36 rows');
select is((select count(*)::int from public.admin_list_barangays(8)), 0, 'a page past the end has no rows');
select is(
  (select barangay_name || ', ' || city_name || ', ' || province_name from public.admin_list_barangays(1) limit 1),
  'Abad Santos, Santa Monica, Surigao del Norte', 'the first row follows the canvas order (barangay, then city)');
select is(
  (select count(*)::int from public.admin_list_barangays(1) a join public.admin_list_barangays(2) b using (barangay_id)),
  0, 'pages 1 and 2 share no rows');
select is(
  (select count(distinct barangay_id)::int from generate_series(1, 7) g, public.admin_list_barangays(g)),
  336, 'the seven pages together list every barangay once');
select is(
  (select array_agg(barangay_name order by barangay_name) from public.admin_list_barangays(1)
   where barangay_name in ('Alegria')),
  array['Alegria', 'Alegria'], 'same-name barangays in different cities are both listed');

-- Filters (used from slice 1.6.1).
select is((select total_count from public.admin_list_barangays(1, '1606700000') limit 1), 335::bigint,
  'province filter: Surigao del Norte has all 335');
select is((select count(*)::int from public.admin_list_barangays(1, '9999999999')), 0,
  'province filter: an unknown province has none');
select is((select total_count from public.admin_list_barangays(1, null, '1606724000') limit 1), 54::bigint,
  'city filter: City of Surigao has 54');
select is((select array_agg(barangay_name) from public.admin_list_barangays(1, null, null, 'osmena')),
  array['Osmeña'], 'search is accent-insensitive: "osmena" finds Osmeña');
select is((select count(*)::int from public.admin_list_barangays(1, null, null, '%')), 0,
  'a % in the search is plain text, not a wildcard');
select is((select count(*)::int from public.admin_list_barangays(1, null, null, '_')), 0,
  'an _ in the search is plain text, not a wildcard');
select is((select count(*)::int from public.admin_list_barangays(1, null, null, '\')), 0,
  'a backslash in the search is plain text');
select is((select total_count from public.admin_list_barangays(1, null, '1606724000', 'san') limit 1), 7::bigint,
  'filters combine: "san" anywhere in the name, City of Surigao only');

select throws_ok($$select * from public.admin_list_barangays(0)$$, '22023', null, 'page 0 is refused');
select throws_ok($$select * from public.admin_list_barangays(null)$$, '22023', null, 'a null page is refused');
select throws_ok($$select * from public.admin_list_barangays(100001)$$, '22023', null, 'a page above 100000 is refused');
select throws_ok($$select * from public.admin_list_barangays(1, null, null, repeat('a', 101))$$, '22023', null,
  'a search longer than 100 characters is refused');

-- ── Everyone else is refused ──────────────────────────────────────────────────
select pg_temp.as_user('{"sub":"user_resident","fva":[0,0],"sts":"active"}');
select throws_ok($$select * from public.admin_list_barangays(1)$$, '42501', 'admins only', 'a resident is refused');

select pg_temp.as_user('{"sub":"user_captain","fva":[0,0],"sts":"active"}');
select throws_ok($$select * from public.admin_list_barangays(1)$$, '42501', 'admins only', 'a captain is refused');

select pg_temp.as_user('{"sub":"user_admin","fva":[0,-1],"sts":"pending"}');
select throws_ok($$select * from public.admin_list_barangays(1)$$, '42501', 'admins only',
  'an admin still setting up 2-step (pending session) is refused');

select pg_temp.as_user('{"sub":"user_admin","fva":[0,0],"sts":"pending"}');
select throws_ok($$select * from public.admin_list_barangays(1)$$, '42501', 'admins only',
  'an admin with a pending session is refused');

select pg_temp.as_user('{"sub":"user_admin","fva":[0,-1],"sts":"active"}');
select throws_ok($$select * from public.admin_list_barangays(1)$$, '42501', 'admins only',
  'an admin without a verified second factor is refused');

select pg_temp.as_user('{"sub":"user_admin","sts":"active"}');
select throws_ok($$select * from public.admin_list_barangays(1)$$, '42501', 'admins only',
  'an admin token without fva is refused');

select pg_temp.as_user('{"sub":"user_admin_off","fva":[0,0],"sts":"active"}');
select throws_ok($$select * from public.admin_list_barangays(1)$$, '42501', 'admins only', 'a disabled admin is refused');

select pg_temp.as_user('{"sub":"user_nobody","fva":[0,0],"sts":"active"}');
select throws_ok($$select * from public.admin_list_barangays(1)$$, '42501', 'admins only',
  'a Clerk user with no account here is refused');

select pg_temp.as_anon();
select throws_ok($$select * from public.admin_list_barangays(1)$$, '42501', null,
  'anon is refused (no permission to run it)');

select pg_temp.as_owner();
select * from finish();
rollback;
