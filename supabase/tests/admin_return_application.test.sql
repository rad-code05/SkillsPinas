-- Slice 2.3.3 (story 2.3, #46): public.admin_return_application, the returned
-- application's re-upload and send again, the decision email's mark and read, and the
-- return in public.admin_barangay_application.
-- Run with `npx supabase test db`. One transaction, rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(59);

-- ── Fixtures (as the owner, which bypasses RLS) ───────────────────────────────
insert into public.users (id, display_name, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Admin', 'active'),
  ('00000000-0000-0000-0000-0000000000b1', 'Test Resident', 'active'),
  ('00000000-0000-0000-0000-0000000000c1', 'Test Captain', 'active'),
  ('00000000-0000-0000-0000-00000000000a', 'Applicant A', 'active'),
  ('00000000-0000-0000-0000-00000000000b', 'Applicant B', 'active'),
  ('00000000-0000-0000-0000-00000000000c', 'Applicant C', 'active'),
  ('00000000-0000-0000-0000-00000000000d', 'Applicant D', 'active');
insert into public.user_identities (provider, external_id, user_id) values
  ('clerk', 'user_admin', '00000000-0000-0000-0000-0000000000a1'),
  ('clerk', 'user_resident', '00000000-0000-0000-0000-0000000000b1'),
  ('clerk', 'user_captain', '00000000-0000-0000-0000-0000000000c1'),
  ('clerk', 'user_a', '00000000-0000-0000-0000-00000000000a'),
  ('clerk', 'user_b', '00000000-0000-0000-0000-00000000000b'),
  ('clerk', 'user_d', '00000000-0000-0000-0000-00000000000d');

create temp table brgy as
  select b.id, row_number() over (order by b.psgc_code) as n
  from public.barangays b join public.cities c on c.id = b.city_id where c.psgc_code = '1606707000';
insert into public.user_roles (user_id, role, barangay_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', null),
  ('00000000-0000-0000-0000-0000000000b1', 'resident', null),
  ('00000000-0000-0000-0000-0000000000c1', 'captain', (select id from brgy where n = 9));

-- Applications: A awaiting check (barangay 1), B awaiting check (2), C rejected (3),
-- D unfinished (4).
insert into public.captain_invites (id, barangay_id, full_name, email, language, code_hash, status, expires_at, created_by, send_id)
select x.invite, b.id, x.name, x.mail, x.lang, encode(extensions.digest(x.mail, 'sha256'), 'hex'), 'used',
       now() + interval '7 days', '00000000-0000-0000-0000-0000000000a1', gen_random_uuid()
from (values ('11111111-0000-4000-8000-00000000000a'::uuid, 1, 'Juana Dela Cruz-Test', 'juana@example.com', 'tl'),
             ('11111111-0000-4000-8000-00000000000b'::uuid, 2, 'B Captain-Test', 'b@example.com', 'en'),
             ('11111111-0000-4000-8000-00000000000c'::uuid, 3, 'C Captain-Test', 'c@example.com', 'en'),
             ('11111111-0000-4000-8000-00000000000d'::uuid, 4, 'D Captain-Test', 'd@example.com', 'en')) x(invite, n, name, mail, lang)
join brgy b on b.n = x.n;
insert into public.captain_applications (id, invite_id, barangay_id, user_id, status, submitted_at, attested_at)
select ('aaaaaaaa-0000-4000-8000-00000000000' || x.k)::uuid, ('11111111-0000-4000-8000-00000000000' || x.k)::uuid,
       (select id from brgy where n = x.n), ('00000000-0000-0000-0000-00000000000' || x.k)::uuid, x.st::public.captain_application_status,
       case when x.st = 'unfinished' then null else '2026-12-28 08:00+00'::timestamptz end,
       case when x.st = 'unfinished' then null else '2026-12-28 08:00+00'::timestamptz end
from (values ('a', 1, 'awaiting_check'), ('b', 2, 'awaiting_check'), ('c', 3, 'rejected'), ('d', 4, 'unfinished')) x(k, n, st);
-- A sent its ID and oath, two days ago (rows and the files in the bucket).
insert into storage.objects (bucket_id, name, metadata, created_at) values
  ('proof-of-office', 'aaaaaaaa-0000-4000-8000-00000000000a/id-00000000-0000-4000-8000-000000000001.jpg', '{"mimetype":"image/jpeg","size":1000}', now() - interval '2 days'),
  ('proof-of-office', 'aaaaaaaa-0000-4000-8000-00000000000a/oath-00000000-0000-4000-8000-000000000002.pdf', '{"mimetype":"application/pdf","size":1000}', now() - interval '2 days');
insert into public.application_documents (application_id, kind, storage_path, mime_type, size_bytes, created_at) values
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'id', 'aaaaaaaa-0000-4000-8000-00000000000a/id-00000000-0000-4000-8000-000000000001.jpg', 'image/jpeg', 1000, now() - interval '2 days'),
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'oath', 'aaaaaaaa-0000-4000-8000-00000000000a/oath-00000000-0000-4000-8000-000000000002.pdf', 'application/pdf', 1000, now() - interval '2 days');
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

-- ── Everyone but an admin with 2-step and an active session is refused ────────
select pg_temp.as_anon();
select throws_ok($$select * from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array['unreadable'], array['id']::public.proof_document_kind[], null)$$,
  '42501', null, 'visitor: refused');
select pg_temp.as_user('user_resident');
select throws_ok($$select * from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array['unreadable'], array['id']::public.proof_document_kind[], null)$$,
  '42501', 'admins only', 'resident: refused');
select pg_temp.as_user('user_captain');
select throws_ok($$select * from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array['unreadable'], array['id']::public.proof_document_kind[], null)$$,
  '42501', 'admins only', 'captain: refused');
select pg_temp.as_user('user_a');
select throws_ok($$select * from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array['unreadable'], array['id']::public.proof_document_kind[], null)$$,
  '42501', 'admins only', 'the applicant: refused (can''t return their own)');
select pg_temp.as_user('user_admin', '[0, 0]', 'pending');
select throws_ok($$select * from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array['unreadable'], array['id']::public.proof_document_kind[], null)$$,
  '42501', 'admins only', 'admin with a pending session: refused');
select pg_temp.as_user('user_admin', '[0, -1]');
select throws_ok($$select * from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array['unreadable'], array['id']::public.proof_document_kind[], null)$$,
  '42501', 'admins only', 'admin without 2-step: refused');
select throws_ok($$select public.admin_mark_decision_emailed('aaaaaaaa-0000-4000-8000-00000000000a', 'returned')$$,
  '42501', 'admins only', 'mark emailed: admin without 2-step refused');
select throws_ok($$select * from public.admin_decision_email('aaaaaaaa-0000-4000-8000-00000000000a')$$,
  '42501', 'admins only', 'decision email: admin without 2-step refused');
select pg_temp.as_user('user_a');
select throws_ok($$select public.admin_mark_decision_emailed('aaaaaaaa-0000-4000-8000-00000000000a', 'returned')$$,
  '42501', 'admins only', 'mark emailed: the applicant refused');
select throws_ok($$select * from public.admin_decision_email('aaaaaaaa-0000-4000-8000-00000000000a')$$,
  '42501', 'admins only', 'decision email: the applicant refused');

-- ── The admin: what a return needs ────────────────────────────────────────────
select pg_temp.as_user('user_admin');
select is((select outcome from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array[]::text[], array['id']::public.proof_document_kind[], null)),
  'invalid', 'no reason: refused');
select is((select outcome from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', null, array['id']::public.proof_document_kind[], null)),
  'invalid', 'reasons null: refused');
select is((select outcome from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array['not_the_holder'], array['id']::public.proof_document_kind[], null)),
  'invalid', 'an unknown reason (Reject''s "not the office holder" isn''t a return reason): refused');
select is((select outcome from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array['unreadable'], array[]::public.proof_document_kind[], null)),
  'invalid', 'no document to send again: refused');
select is((select outcome from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array['other'], array['id']::public.proof_document_kind[], '   ')),
  'invalid', '"other" with a blank note: refused');
select is((select outcome from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array['unreadable'], array['id']::public.proof_document_kind[], repeat('x', 501))),
  'invalid', 'a note over 500 characters: refused');
select is((select outcome from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000c', array['unreadable'], array['id']::public.proof_document_kind[], null)),
  'wrong_state', 'a rejected application can''t be returned');
select is((select outcome from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000d', array['unreadable'], array['id']::public.proof_document_kind[], null)),
  'wrong_state', 'an unfinished application can''t be returned');
select is((select outcome from public.admin_return_application('aaaaaaaa-0000-4000-8000-0000000000ff', array['unreadable'], array['id']::public.proof_document_kind[], null)),
  'not_found', 'an unknown application');
select pg_temp.as_owner();
select is((select status::text from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-00000000000a'), 'awaiting_check',
  'after the refusals A is still awaiting check');

-- ── The admin returns A ───────────────────────────────────────────────────────
select pg_temp.as_user('user_admin');
create temp table answer as
  select * from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a',
    array['other', 'unreadable', 'unreadable'], array['id', 'id']::public.proof_document_kind[], '  The ID photo is blurry.  ');
select results_eq('select outcome, full_name, email, language, barangay_name is not null, city_name is not null, returned_at = now(), has_note from answer',
  $$values ('returned'::text, 'Juana Dela Cruz-Test'::text, 'juana@example.com'::text, 'tl'::text, true, true, true, true)$$,
  'returned: the email''s fields come back, and that there is a note (never the note)');
select pg_temp.as_owner();
select results_eq(
  $$select status::text, decided_by, decided_at = now(), decision_emailed_at from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-00000000000a'$$,
  $$values ('returned'::text, '00000000-0000-0000-0000-0000000000a1'::uuid, true, null::timestamptz)$$,
  'returned: status, who and when; the email not marked yet');
select results_eq(
  $$select reasons, documents::text[], note, returned_by, resent_at from public.application_returns where application_id = 'aaaaaaaa-0000-4000-8000-00000000000a'$$,
  $$values (array['other', 'unreadable']::text[], array['id']::text[], 'The ID photo is blurry.'::text, '00000000-0000-0000-0000-0000000000a1'::uuid, null::timestamptz)$$,
  'the return row: each reason and document once, the note trimmed');
select pg_temp.as_user('user_admin');
select is((select outcome from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array['unreadable'], array['id']::public.proof_document_kind[], null)),
  'wrong_state', 'returning it twice: the second admin is told it was decided');
select pg_temp.as_owner();
select is((select count(*)::int from public.application_returns where application_id = 'aaaaaaaa-0000-4000-8000-00000000000a'), 1,
  'the second return wrote nothing');

-- ── The application screen shows the return ──────────────────────────────────
select pg_temp.as_user('user_admin');
select results_eq(
  $$select status, application_status, return_reasons, return_documents, return_note, returned_by_name, resent_at, decision_emailed_at
    from public.admin_barangay_application((select id from brgy where n = 1))$$,
  $$values ('returned'::text, 'returned'::text, array['other', 'unreadable']::text[], array['id']::text[], 'The ID photo is blurry.'::text, 'Test Admin'::text, null::timestamptz, null::timestamptz)$$,
  'application screen: the barangay is returned, with the return''s reasons, documents, note and admin');

-- ── The decision's email: read and mark ───────────────────────────────────────
select results_eq(
  $$select status, email, language, reasons, documents::text[], emailed_at, has_note from public.admin_decision_email('aaaaaaaa-0000-4000-8000-00000000000a')$$,
  $$values ('returned'::text, 'juana@example.com'::text, 'tl'::text, array['other', 'unreadable']::text[], array['id']::text[], null::timestamptz, true)$$,
  'decision email: a returned application''s email data (no note)');
select is((select count(*)::int from public.admin_decision_email('aaaaaaaa-0000-4000-8000-00000000000b')), 0,
  'decision email: nothing for an application awaiting check');
select throws_ok($$select public.admin_mark_decision_emailed('aaaaaaaa-0000-4000-8000-00000000000a', 'awaiting_check')$$,
  '22023', null, 'mark emailed: only activated or returned');
select is(public.admin_mark_decision_emailed('aaaaaaaa-0000-4000-8000-00000000000a', 'activated'), false,
  'mark emailed: another status marks nothing');
select is(public.admin_mark_decision_emailed('aaaaaaaa-0000-4000-8000-00000000000a', 'returned', now() - interval '1 day'), false,
  'mark emailed: an older decision''s email marks nothing');
select is(public.admin_mark_decision_emailed('aaaaaaaa-0000-4000-8000-00000000000a', 'returned', now()), true,
  'mark emailed: this decision''s email marks it');
select isnt((select emailed_at from public.admin_decision_email('aaaaaaaa-0000-4000-8000-00000000000a')), null,
  'decision email: now says when it went out');

select is((select count(*)::int from public.application_returns where application_id = 'aaaaaaaa-0000-4000-8000-00000000000a'), 1,
  'an admin reads the returns directly too');
-- An activation's email data: no reasons, no documents, no note.
select is((select outcome from public.admin_activate_barangay('aaaaaaaa-0000-4000-8000-00000000000b', (now() at time zone 'Asia/Manila')::date)),
  'activated', 'B is activated (for the activation''s email data)');
select results_eq(
  $$select status, email, reasons, documents::text[], has_note from public.admin_decision_email('aaaaaaaa-0000-4000-8000-00000000000b')$$,
  $$values ('activated'::text, 'b@example.com'::text, null::text[], null::text[], false)$$,
  'decision email: an activated application''s email data');
-- The daily cleanup leaves a returned application's files (two days old) alone.
select pg_temp.as_owner();
select is((select count(*)::int from public.cleanup_daily() c where c.path like 'aaaaaaaa-0000-4000-8000-00000000000a/%'), 0,
  'cleanup: a returned application''s files are kept');

-- ── The captain reads their own return ────────────────────────────────────────
select pg_temp.as_user('user_a');
select results_eq($$select reasons, note from public.application_returns$$,
  $$values (array['other', 'unreadable']::text[], 'The ID photo is blurry.'::text)$$,
  'the applicant reads their own return, with the note');
select pg_temp.as_user('user_a', '[0, -1]');
select is((select count(*)::int from public.application_returns), 0, 'without 2-step: no return');
select pg_temp.as_user('user_b');
select is((select count(*)::int from public.application_returns), 0, 'another applicant: no return');
select pg_temp.as_user('user_resident');
select is((select count(*)::int from public.application_returns), 0, 'a resident: no return');
select throws_ok($$insert into public.application_returns (application_id, reasons, documents) values ('aaaaaaaa-0000-4000-8000-00000000000a', array['unreadable'], array['id']::public.proof_document_kind[])$$,
  '42501', null, 'nobody writes returns directly');

-- ── The returned captain uploads again ────────────────────────────────────────
select pg_temp.as_user('user_a');
select ok(app.own_open_proof_path('aaaaaaaa-0000-4000-8000-00000000000a/id-00000000-0000-4000-8000-000000000003.jpg'),
  'returned: the own folder is open for a new file');
select is(public.reserve_proof_upload('id', 'aaaaaaaa-0000-4000-8000-00000000000a/id-00000000-0000-4000-8000-000000000003.jpg'), 'reserved',
  'returned: a new upload can be reserved');
select pg_temp.as_user('user_b');
select ok(not app.own_open_proof_path('aaaaaaaa-0000-4000-8000-00000000000b/id-00000000-0000-4000-8000-000000000004.jpg'),
  'awaiting check: the folder stays closed');

-- ── Send again ────────────────────────────────────────────────────────────────
select pg_temp.as_user('user_a');
select is((select outcome from public.submit_captain_application(false)), 'not_attested', 'send again: the attestation is still needed');
select results_eq($$select outcome, kinds::text[] from public.submit_captain_application(true)$$,
  $$values ('not_replaced'::text, array['id']::text[])$$,
  'send again: refused until each named document has a new file');
-- A new ID after the return, recorded by the applicant (the return is moved an hour
-- back, since now() is the same all through this transaction).
select pg_temp.as_owner();
update public.application_returns set returned_at = now() - interval '1 hour' where application_id = 'aaaaaaaa-0000-4000-8000-00000000000a';
update public.captain_applications set decided_at = now() - interval '1 hour' where id = 'aaaaaaaa-0000-4000-8000-00000000000a';
insert into storage.objects (bucket_id, name, metadata) values
  ('proof-of-office', 'aaaaaaaa-0000-4000-8000-00000000000a/id-00000000-0000-4000-8000-000000000003.jpg', '{"mimetype":"image/jpeg","size":1200}');
select pg_temp.as_user('user_a');
select results_eq($$select outcome, previous_path from public.record_proof_document('id', 'aaaaaaaa-0000-4000-8000-00000000000a/id-00000000-0000-4000-8000-000000000003.jpg')$$,
  $$values ('recorded'::text, 'aaaaaaaa-0000-4000-8000-00000000000a/id-00000000-0000-4000-8000-000000000001.jpg'::text)$$,
  'returned: the new ID is recorded, the old file named for deletion');
-- A kept file (the oath, not named) gone from the bucket: upload it again too.
select pg_temp.as_owner();
-- Storage refuses direct deletes unless asked (its own guard; the Storage API is how the applicant would do it).
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where name = 'aaaaaaaa-0000-4000-8000-00000000000a/oath-00000000-0000-4000-8000-000000000002.pdf';
select set_config('storage.allow_delete_query', 'false', true);
select pg_temp.as_user('user_a');
select results_eq($$select outcome, kinds::text[] from public.submit_captain_application(true)$$,
  $$values ('not_replaced'::text, array['oath']::text[])$$,
  'send again: refused while a kept file is missing from the bucket');
select pg_temp.as_owner();
insert into storage.objects (bucket_id, name, metadata) values
  ('proof-of-office', 'aaaaaaaa-0000-4000-8000-00000000000a/oath-00000000-0000-4000-8000-000000000002.pdf', '{"mimetype":"application/pdf","size":1000}');
select pg_temp.as_user('user_a');
select results_eq($$select outcome, application_id, sent_at = now() from public.submit_captain_application(true)$$,
  $$values ('sent'::text, 'aaaaaaaa-0000-4000-8000-00000000000a'::uuid, true)$$,
  'send again: sent once the ID was replaced (the oath, not named, may stay)');
select pg_temp.as_owner();
select results_eq(
  $$select status::text, submitted_at = now(), decision_emailed_at from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-00000000000a'$$,
  $$values ('awaiting_check'::text, true, null::timestamptz)$$,
  'send again: back in the queue; the decision''s email state is cleared');
select is((select resent_at = now() from public.application_returns where application_id = 'aaaaaaaa-0000-4000-8000-00000000000a'), true,
  'send again: the return says when it came back');
select pg_temp.as_user('user_admin');
select results_eq($$select status, resent_at = now() from public.admin_barangay_application((select id from brgy where n = 1))$$,
  $$values ('awaiting_check'::text, true)$$,
  'application screen: awaiting check again, sent again after the return');
select is(public.admin_mark_decision_emailed('aaaaaaaa-0000-4000-8000-00000000000a', 'returned'), false,
  'mark emailed: a late mark for the old return changes nothing');
select pg_temp.as_user('user_a');
select ok(not app.own_open_proof_path('aaaaaaaa-0000-4000-8000-00000000000a/id-00000000-0000-4000-8000-000000000005.jpg'),
  'sent again: the folder is closed again');
select is((select outcome from public.submit_captain_application(true)), 'already_sent', 'send again twice: already sent');

-- ── Returned a second time: the latest return counts ─────────────────────────
-- The new ID came before this return, so only a later file counts; the first return
-- (the ID, an hour back) would have let it through.
select pg_temp.as_user('user_admin');
select is((select outcome from public.admin_return_application('aaaaaaaa-0000-4000-8000-00000000000a', array['unreadable'], array['id', 'oath']::public.proof_document_kind[], null)),
  'returned', 'returned a second time, naming the ID and the oath');
select pg_temp.as_user('user_a');
select results_eq($$select outcome, kinds::text[] from public.submit_captain_application(true)$$,
  $$values ('not_replaced'::text, array['id', 'oath']::text[])$$,
  'second return: files from before it don''t count');

-- ── The unfinished join still works as before ─────────────────────────────────
select pg_temp.as_user('user_d');
select is((select outcome from public.submit_captain_application(true)), 'id_missing', 'unfinished: still needs the ID');

select * from finish();
rollback;
