-- Slice 1.6.0 (story 1.6, #15): public.admin_list_barangays, admin-only paging.
-- Slice 2.3.0 (story 2.3, #46): the derived status and its filter, search over the
-- barangay and its city, natural order.
-- Run with `npx supabase test db`. One transaction, rolled back at the end.
-- Counts come from PSA PSGC as of 30 September 2026 (docs/data/places.md).
begin;
create extension if not exists pgtap with schema extensions;
select plan(59);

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

-- Slice 2.3.0: one barangay of Dapa (1606707000) per status case. Applicants each
-- need their own user (one open application per person).
insert into public.users (id, display_name, status)
select ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, 'Applicant ' || n, 'active'
from generate_series(1, 8) n;
create temp table st (n int, barangay_id uuid);
insert into st select n, (select b.id from public.barangays b join public.cities c on c.id = b.city_id
                          where c.psgc_code = '1606707000' and b.name = 'Barangay ' || n)
from generate_series(1, 13) n;
insert into public.user_roles (user_id, role, barangay_id)
select ('00000000-0000-0000-0000-0000000001' || case n when 1 then '01' else '08' end)::uuid, 'captain', barangay_id
from st where n in (1, 12);
-- Invites: n, status, expires in the future?
insert into public.captain_invites (barangay_id, full_name, email, language, code_hash, status, expires_at, created_by, send_id)
select st.barangay_id, 'Captain ' || x.n, 'cap' || x.n || '@example.com', 'en',
       encode(extensions.digest('st-' || x.n, 'sha256'), 'hex'), x.status::public.captain_invite_status,
       now() + case when x.open then interval '7 days' else interval '-1 second' end,
       '00000000-0000-0000-0000-0000000000a1', gen_random_uuid()
from (values (2, 'used', true), (3, 'used', true), (4, 'used', true), (5, 'sent', true), (6, 'sent', false),
             (7, 'revoked', true), (8, 'used', true), (9, 'used', true), (10, 'not_sent', true), (12, 'used', true)) x(n, status, open)
join st on st.n = x.n;
insert into public.captain_applications (invite_id, barangay_id, user_id, status, dilg_confirmed_on, decided_at)
select ci.id, ci.barangay_id, ('00000000-0000-0000-0000-0000000001' || lpad(x.u::text, 2, '0'))::uuid,
       x.status::public.captain_application_status,
       -- An activated application carries its record (slice 2.3.2).
       case when x.status = 'activated' then current_date end, case when x.status = 'activated' then now() end
from (values (2, 2, 'awaiting_check'), (3, 3, 'returned'), (4, 4, 'unfinished'), (8, 5, 'rejected'), (9, 6, 'activated'), (12, 7, 'awaiting_check')) x(n, u, status)
join st on st.n = x.n
join public.captain_invites ci on ci.barangay_id = st.barangay_id;
grant select on st to authenticated, anon;

-- An accented test city, to show the city search folds accents like the barangay's.
insert into public.cities (psgc_code, name, kind, province_id, is_test)
select '9901302000', 'Peñaranda-Test', 'municipality', p.id, true from public.provinces p where p.psgc_code = '1001300000';
insert into public.barangays (psgc_code, name, city_id, is_test)
select '9901302001', 'Liwanag-Test', c.id, true from public.cities c where c.psgc_code = '9901302000';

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
select has_function('public', 'admin_list_barangays', array['integer', 'text', 'text', 'text', 'text'],
  'admin_list_barangays(page, province, city, search, status) exists');
select ok(
  (select not p.prosecdef and p.proconfig = array['search_path=""']
   from pg_proc p where p.oid = 'public.admin_list_barangays(integer, text, text, text, text)'::regprocedure),
  'it is security invoker with an empty search_path');
select ok(not has_function_privilege('anon', 'public.admin_list_barangays(integer, text, text, text, text)', 'execute'),
  'anon cannot run it');
select ok(has_function_privilege('authenticated', 'public.admin_list_barangays(integer, text, text, text, text)', 'execute'),
  'signed-in users can run it (the function itself checks for an admin)');

-- ── An admin with 2-step and an active session ───────────────────────────────
select pg_temp.as_user('{"sub":"user_admin","fva":[0,0],"sts":"active"}');

-- All barangays: Surigao del Norte's 335 plus the test barangay Masagana-Test (slice 2.2.7).
select is((select total_count from public.admin_list_barangays(1) limit 1), 337::bigint,
  'the total is all 337 barangays (335 real, 1 test, 1 test added here)');
select is((select count(*)::int from public.admin_list_barangays(1)), 50, 'page 1 has 50 rows');
select is((select count(*)::int from public.admin_list_barangays(7)), 37, 'page 7, the last, has 37 rows');
select is((select count(*)::int from public.admin_list_barangays(8)), 0, 'a page past the end has no rows');
select is(
  (select barangay_name || ', ' || city_name || ', ' || province_name from public.admin_list_barangays(1) limit 1),
  'Abad Santos, Santa Monica, Surigao del Norte', 'the first row follows the canvas order (barangay, then city)');
select is(
  (select count(*)::int from public.admin_list_barangays(1) a join public.admin_list_barangays(2) b using (barangay_id)),
  0, 'pages 1 and 2 share no rows');
select is(
  (select count(distinct barangay_id)::int from generate_series(1, 7) g, public.admin_list_barangays(g)),
  337, 'the seven pages together list every barangay once');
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

-- Search (slice 2.3.0): every word matches the barangay or its city or municipality.
select is((select count(*)::int from public.admin_list_barangays(1, null, null, 'placer')), 20,
  'a city''s name finds all its barangays: "placer" finds Placer''s 20');
select is((select barangay_name || ', ' || city_name from public.admin_list_barangays(1, null, null, 'san isidro placer')),
  'San Isidro, Placer', '"san isidro placer": the barangay''s words and the city''s word together');
select is((select count(*)::int from public.admin_list_barangays(1, null, null, 'placer isidro')), 1,
  'the order of the words does not matter');
select is((select count(*)::int from public.admin_list_barangays(1, null, null, 'san isidro claver')), 0,
  'every word must match: Claver has no San Isidro');
select is((select barangay_name from public.admin_list_barangays(1, null, null, 'penaranda')), 'Liwanag-Test',
  'the city search is accent-insensitive: "penaranda" finds Peñaranda-Test''s barangay');
select is((select count(*)::int from public.admin_list_barangays(1, null, null, 'PLACER')), 20,
  'the database folds the search itself (a direct call): "PLACER" finds Placer''s 20');
select is((select barangay_name from public.admin_list_barangays(1, null, null, 'Peñaranda')), 'Liwanag-Test',
  'and its accents: "Peñaranda" finds Peñaranda-Test''s barangay');
select is((select count(*)::int from public.admin_list_barangays(1, null, null, '  ')), 50,
  'a search of spaces only filters nothing');

select is((select count(*)::int from public.cities where search_name ~ '[^ -~]'), 0,
  'every city''s search form is plain ASCII (the accent rule covers every loaded name)');

-- Natural order (slice 2.3.0): digits compare as numbers.
select is(
  (select array_agg(r.barangay_name order by r.ordinality)
   from public.admin_list_barangays(1, null, '1606707000', 'barangay') with ordinality r),
  array['Barangay 1', 'Barangay 2', 'Barangay 3', 'Barangay 4', 'Barangay 5', 'Barangay 6', 'Barangay 7',
        'Barangay 8', 'Barangay 9', 'Barangay 10', 'Barangay 11', 'Barangay 12', 'Barangay 13'],
  'numbered barangays sort naturally (2 before 10)');

-- Status (slice 2.3.0), derived from roles, applications and invites.
create temp table got as
  select barangay_name, status from public.admin_list_barangays(1, null, '1606707000', 'barangay');
select is((select status from got where barangay_name = 'Barangay 1'), 'activated', 'a barangay with a captain is activated');
select is((select status from got where barangay_name = 'Barangay 9'), 'activated', 'an activated application makes it activated');
select is((select status from got where barangay_name = 'Barangay 2'), 'awaiting_check', 'an application sent for checking: awaiting_check');
select is((select status from got where barangay_name = 'Barangay 3'), 'returned', 'a returned application: returned');
select is((select status from got where barangay_name = 'Barangay 4'), 'invited', 'an unfinished application: invited');
select is((select status from got where barangay_name = 'Barangay 5'), 'invited', 'an open, sent invite: invited');
select is((select status from got where barangay_name = 'Barangay 10'), 'invited', 'an open invite not sent yet: invited');
select is((select status from got where barangay_name = 'Barangay 6'), 'not_invited', 'an invite past its date: not_invited');
select is((select status from got where barangay_name = 'Barangay 7'), 'not_invited', 'a revoked invite: not_invited');
select is((select status from got where barangay_name = 'Barangay 8'), 'not_invited', 'a rejected application: not_invited');
select is((select status from got where barangay_name = 'Barangay 11'), 'not_invited', 'no invite at all: not_invited');
select is((select status from got where barangay_name = 'Barangay 12'), 'activated',
  'signals overlap (a captain and an application awaiting check): activated wins');
select is(
  (select array_agg(r.barangay_name order by r.ordinality)
   from public.admin_list_barangays(1, null, '1606707000', null, 'invited') with ordinality r),
  array['Barangay 4', 'Barangay 5', 'Barangay 10'], 'the status filter lists only that status');
select is((select total_count from public.admin_list_barangays(1, null, '1606707000', null, 'invited') limit 1), 3::bigint,
  'and the total counts only that status');
select is((select count(*)::int from public.admin_list_barangays(1, null, '1606707000', 'barangay', 'not_invited')), 5,
  'status, city and search combine: Barangay 6, 7, 8, 11 and 13');
select throws_ok($$select * from public.admin_list_barangays(1, null, null, null, 'live')$$, '22023', 'unknown status',
  'an unknown status is refused');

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
