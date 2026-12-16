-- One captain per barangay, one mayor per city (decision 2026-12-14); a person is
-- captain of one barangay only and mayor of one city only (2026-12-16).
-- Run with `npx supabase test db`. One transaction, rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into public.users (id, display_name) values
  ('00000000-0000-0000-0000-0000000000e1', 'Captain One'),
  ('00000000-0000-0000-0000-0000000000e2', 'Captain Two'),
  ('00000000-0000-0000-0000-0000000000e3', 'Mayor One'),
  ('00000000-0000-0000-0000-0000000000e4', 'Mayor Two'),
  ('00000000-0000-0000-0000-0000000000e5', 'Admin One'),
  ('00000000-0000-0000-0000-0000000000e6', 'Admin Two');

-- Fixed places from the Surigao del Norte data (a missing code makes the scope check
-- fail loudly): barangays Taft, Washington, Alang-alang; Surigao City, Alegria, Bacuag.
create function pg_temp.barangay(code text) returns uuid language sql as $$
  select id from public.barangays where psgc_code = code
$$;
create function pg_temp.city(code text) returns uuid language sql as $$
  select id from public.cities where psgc_code = code
$$;

-- ── Structure ─────────────────────────────────────────────────────────────────
select has_index('public', 'user_roles', 'user_roles_one_captain_per_barangay', 'the one-captain index exists');
select has_index('public', 'user_roles', 'user_roles_one_mayor_per_city', 'the one-mayor index exists');
select has_index('public', 'user_roles', 'user_roles_captain_of_one_barangay', 'the one-barangay-per-captain index exists');
select has_index('public', 'user_roles', 'user_roles_mayor_of_one_city', 'the one-city-per-mayor index exists');

-- ── Captains ──────────────────────────────────────────────────────────────────
select lives_ok(
  $$insert into public.user_roles (user_id, role, barangay_id)
    values ('00000000-0000-0000-0000-0000000000e1', 'captain', pg_temp.barangay('1606724048'))$$,
  'a barangay gets its captain');
select throws_ok(
  $$insert into public.user_roles (user_id, role, barangay_id)
    values ('00000000-0000-0000-0000-0000000000e2', 'captain', pg_temp.barangay('1606724048'))$$,
  '23505', 'duplicate key value violates unique constraint "user_roles_one_captain_per_barangay"', 'a second captain for the same barangay is refused');
select lives_ok(
  $$insert into public.user_roles (user_id, role, barangay_id)
    values ('00000000-0000-0000-0000-0000000000e2', 'captain', pg_temp.barangay('1606724068'))$$,
  'another barangay gets its own captain');
select throws_ok(
  $$insert into public.user_roles (user_id, role, barangay_id)
    values ('00000000-0000-0000-0000-0000000000e1', 'captain', pg_temp.barangay('1606724001'))$$,
  '23505', 'duplicate key value violates unique constraint "user_roles_captain_of_one_barangay"', 'a captain cannot also be captain of a second barangay');

-- Election hand-over, inside one transaction (as this whole file is): remove the
-- old captain's row, then add the new captain.
delete from public.user_roles where role = 'captain' and barangay_id = pg_temp.barangay('1606724068');
select lives_ok(
  $$insert into public.user_roles (user_id, role, barangay_id)
    values ('00000000-0000-0000-0000-0000000000e5', 'captain', pg_temp.barangay('1606724068'))$$,
  'after an election the new captain is added once the old one is removed');
select is(
  (select user_id from public.user_roles where role = 'captain' and barangay_id = pg_temp.barangay('1606724068')),
  '00000000-0000-0000-0000-0000000000e5'::uuid, 'the barangay now has only the new captain');

-- ── Mayors ────────────────────────────────────────────────────────────────────
select lives_ok(
  $$insert into public.user_roles (user_id, role, city_id)
    values ('00000000-0000-0000-0000-0000000000e3', 'mayor', pg_temp.city('1606724000'))$$,
  'a city gets its mayor');
select throws_ok(
  $$insert into public.user_roles (user_id, role, city_id)
    values ('00000000-0000-0000-0000-0000000000e4', 'mayor', pg_temp.city('1606724000'))$$,
  '23505', 'duplicate key value violates unique constraint "user_roles_one_mayor_per_city"', 'a second mayor for the same city is refused');
select lives_ok(
  $$insert into public.user_roles (user_id, role, city_id)
    values ('00000000-0000-0000-0000-0000000000e4', 'mayor', pg_temp.city('1606701000'))$$,
  'another city gets its own mayor');
select throws_ok(
  $$insert into public.user_roles (user_id, role, city_id)
    values ('00000000-0000-0000-0000-0000000000e3', 'mayor', pg_temp.city('1606702000'))$$,
  '23505', 'duplicate key value violates unique constraint "user_roles_mayor_of_one_city"', 'a mayor cannot also be mayor of a second city');

-- ── Other roles are unaffected ────────────────────────────────────────────────
select lives_ok(
  $$insert into public.user_roles (user_id, role) values
      ('00000000-0000-0000-0000-0000000000e5', 'admin'),
      ('00000000-0000-0000-0000-0000000000e6', 'admin')$$,
  'there can be several admins');
select lives_ok(
  $$insert into public.user_roles (user_id, role) values
      ('00000000-0000-0000-0000-0000000000e1', 'resident'),
      ('00000000-0000-0000-0000-0000000000e2', 'resident'),
      ('00000000-0000-0000-0000-0000000000e1', 'worker'),
      ('00000000-0000-0000-0000-0000000000e2', 'worker')$$,
  'residents and workers are not limited per place');

select * from finish();
rollback;
