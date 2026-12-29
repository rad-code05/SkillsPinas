-- Slice 2.3.2 (story 2.3, #46): public.admin_activate_barangay and the activation
-- record in public.admin_barangay_application.
-- Run with `npx supabase test db`. One transaction, rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

-- ── Fixtures (as the owner, which bypasses RLS) ───────────────────────────────
insert into public.users (id, display_name, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Admin', 'active'),
  ('00000000-0000-0000-0000-0000000000b1', 'Test Resident', 'active'),
  ('00000000-0000-0000-0000-0000000000c1', 'Test Captain', 'active'),
  ('00000000-0000-0000-0000-00000000000a', 'Applicant A', 'active'),
  ('00000000-0000-0000-0000-00000000000b', 'Applicant B', 'active'),
  ('00000000-0000-0000-0000-00000000000c', 'Applicant C', 'active'),
  ('00000000-0000-0000-0000-00000000000d', 'Applicant D', 'active'),
  ('00000000-0000-0000-0000-00000000000e', 'Applicant E', 'active');
insert into public.user_identities (provider, external_id, user_id) values
  ('clerk', 'user_admin', '00000000-0000-0000-0000-0000000000a1'),
  ('clerk', 'user_resident', '00000000-0000-0000-0000-0000000000b1'),
  ('clerk', 'user_captain', '00000000-0000-0000-0000-0000000000c1'),
  ('clerk', 'user_a', '00000000-0000-0000-0000-00000000000a');

create temp table brgy as
  select b.id, row_number() over (order by b.psgc_code) as n
  from public.barangays b join public.cities c on c.id = b.city_id where c.psgc_code = '1606707000';
insert into public.user_roles (user_id, role, barangay_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', null),
  ('00000000-0000-0000-0000-0000000000b1', 'resident', null),
  ('00000000-0000-0000-0000-0000000000c1', 'captain', (select id from brgy where n = 9));

-- Applications: A awaiting check (barangay 1), B returned (2), C rejected (3),
-- D unfinished (4), E awaiting check on barangay 9, which already has a captain.
insert into public.captain_invites (id, barangay_id, full_name, email, language, code_hash, status, expires_at, created_by, send_id)
select x.invite, b.id, x.name, x.mail, x.lang, encode(extensions.digest(x.mail, 'sha256'), 'hex'), 'used',
       now() + interval '7 days', '00000000-0000-0000-0000-0000000000a1', gen_random_uuid()
from (values ('11111111-0000-4000-8000-00000000000a'::uuid, 1, 'Juana Dela Cruz-Test', 'juana@example.com', 'tl'),
             ('11111111-0000-4000-8000-00000000000b'::uuid, 2, 'B Captain-Test', 'b@example.com', 'en'),
             ('11111111-0000-4000-8000-00000000000c'::uuid, 3, 'C Captain-Test', 'c@example.com', 'en'),
             ('11111111-0000-4000-8000-00000000000d'::uuid, 4, 'D Captain-Test', 'd@example.com', 'en'),
             ('11111111-0000-4000-8000-00000000000e'::uuid, 9, 'E Captain-Test', 'e@example.com', 'ceb')) x(invite, n, name, mail, lang)
join brgy b on b.n = x.n;
insert into public.captain_applications (id, invite_id, barangay_id, user_id, status, submitted_at, attested_at)
select ('aaaaaaaa-0000-4000-8000-00000000000' || x.k)::uuid, ('11111111-0000-4000-8000-00000000000' || x.k)::uuid,
       (select id from brgy where n = x.n), ('00000000-0000-0000-0000-00000000000' || x.k)::uuid, x.st::public.captain_application_status,
       case when x.st = 'unfinished' then null else '2026-12-28 08:00+00'::timestamptz end,
       case when x.st = 'unfinished' then null else '2026-12-28 08:00+00'::timestamptz end
from (values ('a', 1, 'awaiting_check'), ('b', 2, 'returned'), ('c', 3, 'rejected'), ('d', 4, 'unfinished'), ('e', 9, 'awaiting_check')) x(k, n, st);
grant select on brgy to authenticated, anon;

create function pg_temp.as_user(sub text, fva jsonb default '[0, 0]', sts text default 'active') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', sub, 'role', 'authenticated', 'fva', fva, 'sts', sts)::text, true);
  select set_config('role', 'authenticated', true);
$$;
create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  select set_config('role', 'anon', true);
$$;
create function pg_temp.as_owner() returns void language sql as $$
  select set_config('request.jwt.claims', '', true);
  select set_config('role', 'postgres', true);
$$;
grant execute on function pg_temp.as_user(text, jsonb, text), pg_temp.as_anon(), pg_temp.as_owner() to anon, authenticated;

create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Asia/Manila')::date $$;
grant execute on function pg_temp.today() to anon, authenticated;

-- ── Everyone but an admin with 2-step and an active session is refused ────────
select pg_temp.as_anon();
select throws_ok($$select * from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000a', pg_temp.today())$$,
  '42501', null, 'visitor: refused');
select pg_temp.as_user('user_resident');
select throws_ok($$select * from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000a', pg_temp.today())$$,
  '42501', 'admins only', 'resident: refused');
select pg_temp.as_user('user_captain');
select throws_ok($$select * from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000a', pg_temp.today())$$,
  '42501', 'admins only', 'captain: refused');
select pg_temp.as_user('user_a');
select throws_ok($$select * from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000a', pg_temp.today())$$,
  '42501', 'admins only', 'the applicant: refused (can''t activate themselves)');
select pg_temp.as_user('user_admin', '[0, 0]', 'pending');
select throws_ok($$select * from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000a', pg_temp.today())$$,
  '42501', 'admins only', 'admin with a pending session: refused');
select pg_temp.as_user('user_admin', '[0, -1]');
select throws_ok($$select * from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000a', pg_temp.today())$$,
  '42501', 'admins only', 'admin without 2-step: refused');

select pg_temp.as_owner();
select is((select status::text from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-00000000000a'), 'awaiting_check',
  'after the refusals A is still awaiting check');

-- ── The admin: the date ───────────────────────────────────────────────────────
select pg_temp.as_user('user_admin');
select is((select outcome from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000a', pg_temp.today() + 1)), 'bad_date',
  'admin: a DILG date in the future is refused');
select is((select outcome from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000a', pg_temp.today() - 61)), 'bad_date',
  'admin: a DILG date more than 60 days ago is refused');
select is((select outcome from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000a', null)), 'bad_date',
  'admin: no DILG date is refused');

-- ── The admin: the wrong state ────────────────────────────────────────────────
select is((select outcome from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000b', pg_temp.today())), 'wrong_state',
  'admin: a returned application can''t be activated');
select is((select outcome from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000c', pg_temp.today())), 'wrong_state',
  'admin: a rejected application can''t be activated');
select is((select outcome from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000d', pg_temp.today())), 'wrong_state',
  'admin: an unfinished application can''t be activated');
select is((select outcome from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-0000000000ff', pg_temp.today())), 'not_found',
  'admin: an unknown application');

-- A barangay that already has a captain: nothing changes.
select is((select outcome from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000e', pg_temp.today())), 'captain_taken',
  'admin: a barangay with a captain can''t get a second one');
select pg_temp.as_owner();
select is((select status::text from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-00000000000e'), 'awaiting_check',
  'captain_taken: the application is left awaiting check');
select is((select count(*)::int from public.user_roles where user_id = '00000000-0000-0000-0000-00000000000e'), 0,
  'captain_taken: no role granted');

-- An applicant already captain of another barangay (no step allows it today): an error,
-- not "this barangay already has a captain". Undone afterwards.
savepoint captain_elsewhere;
insert into public.user_roles (user_id, role, barangay_id) values
  ('00000000-0000-0000-0000-00000000000a', 'captain', (select id from brgy where n = 5));
select pg_temp.as_user('user_admin');
select throws_ok($$select * from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000a', pg_temp.today())$$,
  '23505', null, 'admin: an applicant who is captain elsewhere is an error, not captain_taken');
select pg_temp.as_owner();
select is((select status::text from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-00000000000a'), 'awaiting_check',
  'captain elsewhere: the application is left awaiting check');
rollback to savepoint captain_elsewhere;

-- ── The admin activates A ─────────────────────────────────────────────────────
select pg_temp.as_user('user_admin');
create temp table result as
  select * from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000a', pg_temp.today() - 60);
select is((select outcome from result), 'activated', 'admin: activated (a DILG date exactly 60 days ago is allowed)');
select is((select full_name || ' ' || email || ' ' || language from result), 'Juana Dela Cruz-Test juana@example.com tl',
  'activated: the captain''s name, email and language for the email');
select ok((select barangay_name is not null and city_name is not null from result), 'activated: barangay and city for the email');

select pg_temp.as_owner();
select is((select status::text from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-00000000000a'), 'activated',
  'the application is activated');
select is((select dilg_confirmed_on from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-00000000000a'), pg_temp.today() - 60,
  'the DILG date is stored');
select is((select decided_by from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-00000000000a'),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'the admin who activated is stored');
select ok((select decided_at > now() - interval '1 minute' from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-00000000000a'),
  'when it was activated is stored');
select is((select barangay_id from public.user_roles where user_id = '00000000-0000-0000-0000-00000000000a' and role = 'captain'),
  (select id from brgy where n = 1), 'the applicant is captain of the barangay');
select is((select granted_by from public.user_roles where user_id = '00000000-0000-0000-0000-00000000000a' and role = 'captain'),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'the role names the admin who granted it');
select ok((select (granted_at at time zone 'Asia/Manila')::date = pg_temp.today()
           from public.user_roles where user_id = '00000000-0000-0000-0000-00000000000a' and role = 'captain'),
  'the term starts today (granted_at)');

select pg_temp.as_user('user_admin');
select is((select outcome from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000a', pg_temp.today())), 'wrong_state',
  'admin: an activated application can''t be activated again');

-- ── The application screen shows the record ───────────────────────────────────
select is((select status from public.admin_barangay_application((select id from brgy where n = 1))), 'activated',
  'application screen: the barangay is activated');
select is((select dilg_confirmed_on from public.admin_barangay_application((select id from brgy where n = 1))), pg_temp.today() - 60,
  'application screen: the DILG date');
select is((select decided_by_name from public.admin_barangay_application((select id from brgy where n = 1))), 'Test Admin',
  'application screen: the admin who activated');
select ok((select decided_at is not null from public.admin_barangay_application((select id from brgy where n = 1))),
  'application screen: when');
select ok((select decided_at is null and dilg_confirmed_on is null from public.admin_barangay_application((select id from brgy where n = 2))),
  'application screen: no record for an application not decided');

-- ── The activated captain ─────────────────────────────────────────────────────
select pg_temp.as_user('user_a');
select is((select status::text from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-00000000000a'), 'activated',
  'the captain reads their own activated application');
select throws_ok($$select * from public.admin_barangay_application((select id from brgy where n = 1))$$,
  '42501', 'admins only', 'the captain can''t read the admin''s application screen');

-- ── The record is complete ────────────────────────────────────────────────────
select pg_temp.as_owner();
select throws_ok($$update public.captain_applications set status = 'activated' where id = 'aaaaaaaa-0000-4000-8000-00000000000e'$$,
  '23514', null, 'an activated application needs its DILG date and decision time');
select pg_temp.as_user('user_admin');
select throws_ok($$update public.captain_applications set status = 'activated' where id = 'aaaaaaaa-0000-4000-8000-00000000000e'$$,
  '42501', null, 'admin: no direct writes, only the function');

select * from finish();
rollback;
