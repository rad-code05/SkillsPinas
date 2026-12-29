-- Slice 2.3.1 (story 2.3, #46): public.admin_barangay_application, app.barangay_status
-- and the admins' read policy on proof-of-office files.
-- Run with `npx supabase test db`. One transaction, rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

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
  ('clerk', 'user_a', '00000000-0000-0000-0000-00000000000a'),
  ('clerk', 'user_b', '00000000-0000-0000-0000-00000000000b');

create temp table brgy as
  select b.id, row_number() over (order by b.psgc_code) as n
  from public.barangays b join public.cities c on c.id = b.city_id where c.psgc_code = '1606707000';
insert into public.user_roles (user_id, role, barangay_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', null),
  ('00000000-0000-0000-0000-0000000000b1', 'resident', null),
  ('00000000-0000-0000-0000-0000000000c1', 'captain', (select id from brgy where n = 9));

-- A sent for checking on barangay 1 (two documents); B unfinished on barangay 2 (one document).
insert into public.captain_invites (id, barangay_id, full_name, email, language, code_hash, status, expires_at, created_by, send_id)
select x.invite, b.id, x.name, x.mail, 'en', encode(extensions.digest(x.mail, 'sha256'), 'hex'), 'used',
       now() + interval '7 days', '00000000-0000-0000-0000-0000000000a1', gen_random_uuid()
from (values ('11111111-0000-4000-8000-000000000001'::uuid, 1, 'Juana Dela Cruz-Test', 'juana@example.com'),
             ('11111111-0000-4000-8000-000000000002'::uuid, 2, 'Pedro Santos-Test', 'pedro@example.com')) x(invite, n, name, mail)
join brgy b on b.n = x.n;
insert into public.captain_applications (id, invite_id, barangay_id, user_id, status, submitted_at, attested_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', (select id from brgy where n = 1),
   '00000000-0000-0000-0000-00000000000a', 'awaiting_check', '2026-12-28 08:00+00', '2026-12-28 07:59+00'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000002', (select id from brgy where n = 2),
   '00000000-0000-0000-0000-00000000000b', 'unfinished', null, null);
insert into public.application_documents (application_id, kind, storage_path, mime_type, size_bytes) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'proclamation',
   'aaaaaaaa-0000-4000-8000-000000000001/proclamation-00000000-0000-4000-8000-000000000003.pdf', 'application/pdf', 2000),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'id',
   'aaaaaaaa-0000-4000-8000-000000000001/id-00000000-0000-4000-8000-000000000001.jpg', 'image/jpeg', 1000),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'id',
   'bbbbbbbb-0000-4000-8000-000000000002/id-00000000-0000-4000-8000-000000000002.png', 'image/png', 500);
insert into storage.objects (bucket_id, name, metadata) values
  ('proof-of-office', 'aaaaaaaa-0000-4000-8000-000000000001/id-00000000-0000-4000-8000-000000000001.jpg', '{"mimetype":"image/jpeg"}'),
  ('proof-of-office', 'bbbbbbbb-0000-4000-8000-000000000002/id-00000000-0000-4000-8000-000000000002.png', '{"mimetype":"image/png"}');
-- Barangay 4: C's application was rejected, then D's came in (the newer one is shown).
-- Barangay 5: E's application was returned.
insert into public.captain_invites (id, barangay_id, full_name, email, language, code_hash, status, expires_at, created_by, send_id)
select x.invite, b.id, x.name, x.mail, 'en', encode(extensions.digest(x.mail, 'sha256'), 'hex'), 'used',
       now() + interval '7 days', '00000000-0000-0000-0000-0000000000a1', gen_random_uuid()
from (values ('11111111-0000-4000-8000-00000000000c'::uuid, 4, 'Old Captain-Test', 'old@example.com'),
             ('11111111-0000-4000-8000-00000000000d'::uuid, 4, 'New Captain-Test', 'new@example.com'),
             ('11111111-0000-4000-8000-00000000000e'::uuid, 5, 'Returned Captain-Test', 'ret@example.com')) x(invite, n, name, mail)
join brgy b on b.n = x.n;
insert into public.captain_applications (invite_id, barangay_id, user_id, status, submitted_at, attested_at) values
  ('11111111-0000-4000-8000-00000000000c', (select id from brgy where n = 4), '00000000-0000-0000-0000-00000000000c',
   'rejected', '2026-12-20 08:00+00', '2026-12-20 08:00+00'),
  ('11111111-0000-4000-8000-00000000000d', (select id from brgy where n = 4), '00000000-0000-0000-0000-00000000000d',
   'awaiting_check', '2026-12-27 08:00+00', '2026-12-27 08:00+00'),
  ('11111111-0000-4000-8000-00000000000e', (select id from brgy where n = 5), '00000000-0000-0000-0000-00000000000e',
   'returned', '2026-12-26 08:00+00', '2026-12-26 08:00+00');
grant select on brgy to authenticated, anon;

create function pg_temp.as_user(sub text, fva jsonb default '[0, 0]', sts text default 'active') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', sub, 'role', 'authenticated', 'fva', fva, 'sts', sts)::text, true);
  select set_config('role', 'authenticated', true);
$$;
create function pg_temp.as_user_no_fva(sub text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', sub, 'role', 'authenticated', 'sts', 'active')::text, true);
  select set_config('role', 'authenticated', true);
$$;
create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  select set_config('role', 'anon', true);
$$;
grant execute on function pg_temp.as_user(text, jsonb, text), pg_temp.as_user_no_fva(text), pg_temp.as_anon() to anon, authenticated;

-- ── The admin ─────────────────────────────────────────────────────────────────
select pg_temp.as_user('user_admin');

select is((select count(*)::int from public.admin_barangay_application((select id from brgy where n = 1))), 1,
  'admin: one row for a barangay');
select is((select status from public.admin_barangay_application((select id from brgy where n = 1))), 'awaiting_check',
  'admin: the derived status');
select is((select application_status from public.admin_barangay_application((select id from brgy where n = 1))), 'awaiting_check',
  'admin: the application''s status');
select is((select full_name || ' ' || email from public.admin_barangay_application((select id from brgy where n = 1))),
  'Juana Dela Cruz-Test juana@example.com', 'admin: name and email come from the invite');
select is((select attested_at from public.admin_barangay_application((select id from brgy where n = 1))),
  '2026-12-28 07:59+00'::timestamptz, 'admin: the attestation time');
select is((select jsonb_array_length(documents) from public.admin_barangay_application((select id from brgy where n = 1))), 2,
  'admin: every document of the application');
select is((select documents -> 0 ->> 'kind' from public.admin_barangay_application((select id from brgy where n = 1))), 'id',
  'admin: documents in the join''s order (id first)');
select is((select documents -> 1 ->> 'storage_path' from public.admin_barangay_application((select id from brgy where n = 1))),
  'aaaaaaaa-0000-4000-8000-000000000001/proclamation-00000000-0000-4000-8000-000000000003.pdf',
  'admin: each document''s storage path, for the server');
select is((select (documents -> 0 ->> 'size_bytes')::int from public.admin_barangay_application((select id from brgy where n = 1))), 1000,
  'admin: each document''s size');

-- An unfinished application isn't shown: the barangay is "invited", no application.
select is((select status from public.admin_barangay_application((select id from brgy where n = 2))), 'invited',
  'admin: an unfinished application counts as invited');
select ok((select application_id is null and documents is null and email is null
           from public.admin_barangay_application((select id from brgy where n = 2))),
  'admin: an unfinished application is not shown');
select is((select status from public.admin_barangay_application((select id from brgy where n = 9))), 'activated',
  'admin: a barangay with a captain is activated');
select is((select status from public.admin_barangay_application((select id from brgy where n = 3))), 'not_invited',
  'admin: a barangay with nothing is not invited');
select is((select count(*)::int from public.admin_barangay_application('00000000-0000-4000-8000-00000000dead')), 0,
  'admin: no row for an unknown barangay');

select is((select full_name || ' ' || application_status from public.admin_barangay_application((select id from brgy where n = 4))),
  'New Captain-Test awaiting_check', 'admin: the latest sent application, not an older rejected one');
select is((select jsonb_array_length(documents) from public.admin_barangay_application((select id from brgy where n = 4))), 0,
  'admin: an application without files has an empty document list');
select is((select status || ' ' || application_status from public.admin_barangay_application((select id from brgy where n = 5))),
  'returned returned', 'admin: a returned application');

-- The list still uses the same rule.
select is((select status from public.admin_list_barangays(1, null, '1606707000', null, 'awaiting_check')
           where barangay_id = (select id from brgy where n = 1)), 'awaiting_check',
  'admin: the list''s status comes from the same rule');

-- Admins read proof files; not other buckets' rules changed.
-- Only the fixture's files: other runs may have left objects in the local bucket.
select is((select count(*)::int from storage.objects where bucket_id = 'proof-of-office'
           and (name like 'aaaaaaaa-%' or name like 'bbbbbbbb-%')), 2,
  'admin: reads every proof-of-office file');

-- ── Everyone else ─────────────────────────────────────────────────────────────
select pg_temp.as_user('user_resident');
select throws_ok($$ select * from public.admin_barangay_application((select id from brgy where n = 1)) $$, '42501', null,
  'resident: refused');
select is((select count(*)::int from storage.objects where bucket_id = 'proof-of-office'), 0, 'resident: reads no proof file');

select pg_temp.as_user('user_captain');
select throws_ok($$ select * from public.admin_barangay_application((select id from brgy where n = 1)) $$, '42501', null,
  'captain: refused');
select is((select count(*)::int from storage.objects where bucket_id = 'proof-of-office'), 0, 'captain: reads no proof file');

-- Applicant B (unfinished): its own file only, as before; A's never.
select pg_temp.as_user('user_b');
select throws_ok($$ select * from public.admin_barangay_application((select id from brgy where n = 1)) $$, '42501', null,
  'applicant: refused');
select is((select count(*)::int from storage.objects where bucket_id = 'proof-of-office'), 1, 'applicant: reads only their own file');
select is((select count(*)::int from storage.objects where bucket_id = 'proof-of-office' and name like 'aaaaaaaa%'), 0,
  'applicant: reads no other application''s file');

select pg_temp.as_user('user_admin', '[0, -1]', 'pending');
select throws_ok($$ select * from public.admin_barangay_application((select id from brgy where n = 1)) $$, '42501', null,
  'admin with a pending session: refused');
select is((select count(*)::int from storage.objects where bucket_id = 'proof-of-office'), 0,
  'admin with a pending session: reads no proof file');

select pg_temp.as_user('user_admin', '[0, -1]', 'active');
select throws_ok($$ select * from public.admin_barangay_application((select id from brgy where n = 1)) $$, '42501', null,
  'admin without 2-step: refused');
select is((select count(*)::int from storage.objects where bucket_id = 'proof-of-office'), 0,
  'admin without 2-step: reads no proof file');

select pg_temp.as_user_no_fva('user_admin');
select throws_ok($$ select * from public.admin_barangay_application((select id from brgy where n = 1)) $$, '42501', null,
  'admin without the fva claim: refused');

select pg_temp.as_anon();
select throws_ok($$ select * from public.admin_barangay_application((select id from brgy where n = 1)) $$, '42501', null,
  'visitor: no execute grant');
select is((select count(*)::int from storage.objects where bucket_id = 'proof-of-office'), 0, 'visitor: reads no proof file');

select * from finish();
rollback;
