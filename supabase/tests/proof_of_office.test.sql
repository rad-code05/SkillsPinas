-- Slice 2.2.2 (story 2.2, #45): the proof-of-office bucket, its storage policies,
-- application_documents, record_proof_document and the daily cleanup functions.
-- Also the upload reservations (the rate limit: reserve_proof_upload).
-- Run with `npx supabase test db`. One transaction, rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(52);

-- ── Fixtures (as the owner, which bypasses RLS) ───────────────────────────────
insert into public.users (id, display_name, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Admin', 'active'),
  ('00000000-0000-0000-0000-00000000000a', 'Juana A-Test', 'active'),
  ('00000000-0000-0000-0000-00000000000b', 'Juana B-Test', 'active'),
  ('00000000-0000-0000-0000-00000000000c', 'Juana C-Test', 'active');
insert into public.user_identities (provider, external_id, user_id) values
  ('clerk', 'user_admin', '00000000-0000-0000-0000-0000000000a1'),
  ('clerk', 'user_a', '00000000-0000-0000-0000-00000000000a'),
  ('clerk', 'user_b', '00000000-0000-0000-0000-00000000000b'),
  ('clerk', 'user_c', '00000000-0000-0000-0000-00000000000c');
insert into public.user_roles (user_id, role, barangay_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', null);

create temp table brgy as
  select id, row_number() over (order by psgc_code) as n from public.barangays;
-- One used invite and one application per applicant: A and B unfinished, C sent for checking.
create temp table apps (k text primary key, n integer, app_id uuid, user_id uuid, status public.captain_application_status);
insert into apps values
  ('a', 1, 'aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-00000000000a', 'unfinished'),
  ('b', 2, 'bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-0000-0000-00000000000b', 'unfinished'),
  ('c', 3, 'cccccccc-0000-4000-8000-000000000003', '00000000-0000-0000-0000-00000000000c', 'awaiting_check');
insert into public.captain_invites (id, barangay_id, full_name, email, language, code_hash, status, expires_at, created_by, send_id)
select gen_random_uuid(), b.id, 'Juana Test', x.k || '@example.com', 'en', encode(extensions.digest(x.k, 'sha256'), 'hex'), 'used', now() + interval '7 days',
       '00000000-0000-0000-0000-0000000000a1', gen_random_uuid()
from apps x join brgy b on b.n = x.n;
insert into public.captain_applications (id, invite_id, barangay_id, user_id, status)
select x.app_id, ci.id, ci.barangay_id, x.user_id, x.status
from apps x join brgy b on b.n = x.n join public.captain_invites ci on ci.barangay_id = b.id;

insert into storage.buckets (id, name) values ('other-bucket', 'other-bucket');
-- Paths we know. Objects are inserted as the owner (Storage would do it after a signed upload).
create function pg_temp.p(app text, kind text, n integer, ext text default 'jpg') returns text language sql immutable as $$
  select app || '/' || kind || '-' || '00000000-0000-4000-8000-' || lpad(n::text, 12, '0') || '.' || ext;
$$;
create function pg_temp.put(name text, age interval default '0', mime text default 'image/jpeg', bucket text default 'proof-of-office')
returns void language sql as $$
  insert into storage.objects (bucket_id, name, metadata, created_at)
  values (bucket, name, jsonb_build_object('mimetype', mime, 'size', 2048), now() - age);
$$;

create function pg_temp.as_user(sub text, fva jsonb default '[0, 0]', sts text default 'active') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', sub, 'role', 'authenticated', 'fva', fva, 'sts', sts)::text, true);
  select set_config('role', 'authenticated', true);
$$;
create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
  select set_config('role', 'anon', true);
$$;
create function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"service_role"}', true);
  select set_config('role', 'service_role', true);
$$;
create function pg_temp.as_owner() returns void language sql as $$
  select set_config('role', 'postgres', true);
  select set_config('request.jwt.claims', '', true);
$$;
grant select on apps to anon, authenticated, service_role;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

-- ── Structure ─────────────────────────────────────────────────────────────────
select is(
  (select row(public, file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'proof-of-office'),
  row(false, 10485760::bigint, array['image/jpeg', 'image/png', 'application/pdf'])::text,
  'proof-of-office is private, 10 MB, JPG / PNG / PDF only');
select ok((select relrowsecurity from pg_class where oid = 'public.application_documents'::regclass), 'RLS is on');
select ok(
  (select bool_and(not has_table_privilege(r, 'public.application_documents', p))
   from unnest(array['anon', 'authenticated', 'service_role']) r,
        unnest(array['insert', 'update', 'delete']) p)
  and not has_table_privilege('anon', 'public.application_documents', 'select'),
  'nobody writes document rows directly; anon cannot read them');
select ok(
  (select bool_and(p.prosecdef and p.proconfig = array['search_path=""'])
   from pg_proc p where p.oid in ('public.record_proof_document(public.proof_document_kind, text)'::regprocedure,
                                  'public.cleanup_daily()'::regprocedure,
                                  'public.forget_deleted_documents()'::regprocedure,
                                  'public.reserve_proof_upload(public.proof_document_kind, text)'::regprocedure,
                                  'app.own_open_proof_path(text)'::regprocedure,
                                  'app.proof_path_reserved(text)'::regprocedure)),
  'the new functions are security definer with an empty search_path');
select ok(
  (select bool_and(not has_function_privilege(r, f, 'execute'))
   from unnest(array['anon', 'authenticated']) r,
        unnest(array['public.cleanup_daily()', 'public.forget_deleted_documents()']) f)
  and has_function_privilege('service_role', 'public.cleanup_daily()', 'execute')
  and has_function_privilege('service_role', 'public.forget_deleted_documents()', 'execute'),
  'only the service role runs the cleanup functions');
select ok(
  has_function_privilege('authenticated', 'public.record_proof_document(public.proof_document_kind, text)', 'execute')
  and not has_function_privilege('anon', 'public.record_proof_document(public.proof_document_kind, text)', 'execute')
  and has_function_privilege('authenticated', 'public.reserve_proof_upload(public.proof_document_kind, text)', 'execute')
  and not has_function_privilege('anon', 'public.reserve_proof_upload(public.proof_document_kind, text)', 'execute'),
  'only signed-in accounts may reserve and record a document');
select ok(
  (select relrowsecurity from pg_class where oid = 'app.proof_upload_reservations'::regclass)
  and (select bool_and(not has_table_privilege(r, 'app.proof_upload_reservations', p))
       from unnest(array['anon', 'authenticated', 'service_role']) r,
            unnest(array['select', 'insert', 'update', 'delete']) p),
  'upload reservations: RLS on, no direct access for anyone');
select is(
  (select count(*)::integer from pg_policies where schemaname = 'storage' and tablename = 'objects'
     and policyname like 'proof-of-office:%' and cmd = 'UPDATE'),
  0, 'no UPDATE policy: a stored file is never overwritten');
select is(
  (select array_agg(cmd order by cmd)::text from pg_policies where schemaname = 'storage' and tablename = 'objects'
     and policyname like 'proof-of-office:%' and roles = '{authenticated}'),
  -- Two SELECT policies since slice 2.3.1: the applicant's own files and the admins' read.
  '{DELETE,INSERT,SELECT,SELECT}', 'insert, read and delete, for signed-in accounts only');

-- ── Reservations (reserve_proof_upload) ───────────────────────────────────────
select pg_temp.as_user('user_a');
select is(public.reserve_proof_upload('id', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 1)), 'reserved',
  'an applicant reserves a path in their own folder');
select throws_ok($$ select public.reserve_proof_upload('id', pg_temp.p('bbbbbbbb-0000-4000-8000-000000000002', 'id', 20)) $$,
  '22023', null, 'not in another applicant''s folder');
select throws_ok($$ select public.reserve_proof_upload('oath', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 21)) $$,
  '22023', null, 'not a path of another kind');
select pg_temp.as_user('user_a', '[0, -1]');
select throws_ok($$ select public.reserve_proof_upload('id', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 22)) $$,
  '42501', null, 'not without a verified second factor');
select pg_temp.as_user('user_c');
select is(public.reserve_proof_upload('id', pg_temp.p('cccccccc-0000-4000-8000-000000000003', 'id', 23)), 'not_open',
  'not_open once the application was sent for checking');
select pg_temp.as_owner();
insert into app.proof_upload_reservations (path, application_id)
  select pg_temp.p('bbbbbbbb-0000-4000-8000-000000000002', 'id', 100 + g), 'bbbbbbbb-0000-4000-8000-000000000002'
  from generate_series(1, 15) g;
insert into app.proof_upload_reservations (path, application_id, reserved_at) values
  (pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 24), 'aaaaaaaa-0000-4000-8000-000000000001', now() - interval '3 hours');
select pg_temp.as_user('user_b');
select is(public.reserve_proof_upload('id', pg_temp.p('bbbbbbbb-0000-4000-8000-000000000002', 'id', 25)), 'rate_limited',
  'the 16th reservation within an hour is refused');

-- ── Uploads (storage.objects INSERT policy) ───────────────────────────────────
select pg_temp.as_user('user_a');
select lives_ok($$ select pg_temp.put(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 1)) $$,
  'an applicant uploads a reserved path to their own unfinished application''s folder');
select throws_ok($$ select pg_temp.put(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 26)) $$,
  '42501', null, 'not a path nobody reserved');
select throws_ok($$ select pg_temp.put(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 24)) $$,
  '42501', null, 'not with a reservation older than the signed URL''s 2 hours');
select throws_ok($$ select pg_temp.put(pg_temp.p('bbbbbbbb-0000-4000-8000-000000000002', 'id', 2)) $$,
  '42501', null, 'not into another applicant''s folder');
select throws_ok($$ select pg_temp.put('aaaaaaaa-0000-4000-8000-000000000001/id.exe') $$,
  '42501', null, 'not with any other path shape');
select throws_ok($$ select pg_temp.put(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'selfie', 3)) $$,
  '42501', null, 'not with an unknown document kind');
select throws_ok($$ select pg_temp.put(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 4, 'gif')) $$,
  '42501', null, 'not with another extension');
select throws_ok($$ select pg_temp.put(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 5), '0', 'image/jpeg', 'other-bucket') $$,
  '42501', null, 'not into another bucket');
select pg_temp.as_user('user_a', '[0, -1]');
select throws_ok($$ select pg_temp.put(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 6)) $$,
  '42501', null, 'not without a verified second factor');
select pg_temp.as_user('user_a', '[0, 0]', 'pending');
select throws_ok($$ select pg_temp.put(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 7)) $$,
  '42501', null, 'not with a pending session');
select pg_temp.as_user('user_c');
select throws_ok($$ select pg_temp.put(pg_temp.p('cccccccc-0000-4000-8000-000000000003', 'id', 8)) $$,
  '42501', null, 'not once the application was sent for checking');
select pg_temp.as_anon();
select throws_ok($$ select pg_temp.put(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 9)) $$,
  '42501', null, 'anon uploads nothing');

-- ── Reads and deletes (same rule) ─────────────────────────────────────────────
select pg_temp.as_user('user_a');
select is((select count(*)::integer from storage.objects where bucket_id = 'proof-of-office'), 1,
  'the applicant sees their own file');
select pg_temp.as_user('user_b');
select is((select count(*)::integer from storage.objects where bucket_id = 'proof-of-office'), 0,
  'another applicant sees none of it');
select is(app.own_open_proof_path(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 1)), false,
  'and may not delete it (the delete policy uses the same rule)');
select pg_temp.as_anon();
select is((select count(*)::integer from storage.objects where bucket_id = 'proof-of-office'), 0, 'anon sees no file');

-- ── record_proof_document ─────────────────────────────────────────────────────
select pg_temp.as_user('user_a');
select is(
  (select row(outcome, previous_path)::text from public.record_proof_document('id', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 1))),
  row('recorded', null::text)::text, 'records an uploaded file');
select is(
  (select row(kind, mime_type, size_bytes)::text from public.application_documents),
  row('id', 'image/jpeg', 2048)::text, 'the applicant reads the row; type and size come from Storage');
select public.reserve_proof_upload('id', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 10));
select pg_temp.put(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 10));
select is(
  (select row(outcome, previous_path)::text from public.record_proof_document('id', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 10))),
  row('recorded', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 1))::text,
  'a new file of the same kind replaces the row and names the old file');
select is((select count(*)::integer from public.application_documents), 1, 'still one row per kind');
select throws_ok($$ select * from public.record_proof_document('id', pg_temp.p('bbbbbbbb-0000-4000-8000-000000000002', 'id', 11)) $$,
  '22023', null, 'refuses another application''s path');
select public.reserve_proof_upload('oath', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'oath', 12, 'pdf'));
select pg_temp.put(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'oath', 12, 'pdf'), '0', 'application/pdf');
select throws_ok($$ select * from public.record_proof_document('id', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'oath', 12, 'pdf')) $$,
  '22023', null, 'refuses a path of another kind');
select is(
  (select outcome from public.record_proof_document('proclamation', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'proclamation', 13, 'pdf'))),
  'missing', 'answers missing when the file isn''t in the bucket');
select public.reserve_proof_upload('id', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 18, 'png'));
select pg_temp.put(pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 18, 'png'));
select throws_ok($$ select * from public.record_proof_document('id', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 18, 'png')) $$,
  '22023', null, 'refuses a file whose stored type isn''t its extension''s (JPEG named .png)');
select pg_temp.as_user('user_a', '[0, -1]');
select throws_ok($$ select * from public.record_proof_document('id', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 10)) $$,
  '42501', null, 'needs a verified second factor');
select pg_temp.as_user('user_a', '[0, 0]', 'pending');
select throws_ok($$ select * from public.record_proof_document('id', pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 10)) $$,
  '42501', null, 'needs an active session');
select pg_temp.as_user('user_c');
select is(
  (select outcome from public.record_proof_document('id', pg_temp.p('cccccccc-0000-4000-8000-000000000003', 'id', 14))),
  'not_open', 'not_open once the application was sent for checking');
select pg_temp.as_user('user_b');
select is((select count(*)::integer from public.application_documents), 0, 'another applicant reads none of the rows');
select pg_temp.as_user('user_admin');
select is((select count(*)::integer from public.application_documents), 1, 'an admin with 2-step reads every row');
select pg_temp.as_anon();
select throws_ok($$ select count(*) from public.application_documents $$, '42501', null, 'anon cannot read rows');

-- ── Daily cleanup ─────────────────────────────────────────────────────────────
select pg_temp.as_owner();
insert into app.join_code_tries (bucket, hour, tries) values
  (repeat('1', 64), date_trunc('hour', now()) - interval '1 hour', 3),
  (repeat('2', 64), date_trunc('hour', now()) - interval '30 days', 1),
  (repeat('3', 64), date_trunc('hour', now()), 2);
insert into app.proof_upload_reservations (path, application_id, reserved_at) values
  (pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 27), 'aaaaaaaa-0000-4000-8000-000000000001', now() - interval '2 days');
-- A's recorded file and its spare oath upload made 25 hours ago (still unfinished);
-- C's recorded file 25 hours ago (sent for checking) and an orphan beside it; B's fresh upload.
update storage.objects set created_at = now() - interval '25 hours'
  where bucket_id = 'proof-of-office' and name like 'aaaaaaaa-%';
select pg_temp.put(pg_temp.p('cccccccc-0000-4000-8000-000000000003', 'id', 15), '25 hours');
insert into public.application_documents (application_id, kind, storage_path, mime_type, size_bytes)
  values ('cccccccc-0000-4000-8000-000000000003', 'id', pg_temp.p('cccccccc-0000-4000-8000-000000000003', 'id', 15), 'image/jpeg', 2048);
select pg_temp.put(pg_temp.p('cccccccc-0000-4000-8000-000000000003', 'oath', 16), '25 hours');
select pg_temp.put(pg_temp.p('bbbbbbbb-0000-4000-8000-000000000002', 'id', 17), '1 hour');
select pg_temp.put('old/elsewhere.jpg', '30 days', 'image/jpeg', 'other-bucket');

select pg_temp.as_user('user_a');
select throws_ok($$ select * from public.cleanup_daily() $$, '42501', null, 'a signed-in account cannot run the cleanup');
select pg_temp.as_service();
create temp table swept as select path from public.cleanup_daily();
select pg_temp.as_owner();
select is(
  (select array_agg(path order by path) from swept),
  array[pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 1),
        pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 10),
        pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 18, 'png'),
        pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'oath', 12, 'pdf'),
        pg_temp.p('cccccccc-0000-4000-8000-000000000003', 'oath', 16)],
  'returns old files of unfinished applications and old orphans; keeps sent ones, fresh ones and other buckets');
-- Other tries of this hour may exist (e2e visitors in the shared local database): check the rule, not the whole table.
select ok(
  not exists (select 1 from app.join_code_tries where hour < date_trunc('hour', now()))
  and exists (select 1 from app.join_code_tries where bucket = repeat('3', 64)),
  'deletes the join-code tries of past hours and keeps this hour''s');
select ok(
  not exists (select 1 from app.proof_upload_reservations where path = pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 27))
  and exists (select 1 from app.proof_upload_reservations where path = pg_temp.p('aaaaaaaa-0000-4000-8000-000000000001', 'id', 10)),
  'deletes upload reservations older than a day and keeps fresh ones');

-- The Storage API deletes A's files (simulated: the flag Storage itself sets).
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where bucket_id = 'proof-of-office' and name like 'aaaaaaaa-%';
select set_config('storage.allow_delete_query', 'false', true);
select pg_temp.as_service();
select is(public.forget_deleted_documents(), 1, 'forgets the row whose file is gone');
select pg_temp.as_owner();
select is(
  (select array_agg(storage_path) from public.application_documents),
  array[pg_temp.p('cccccccc-0000-4000-8000-000000000003', 'id', 15)], 'and keeps the rows whose file is still there');
select pg_temp.as_service();
select is(public.forget_deleted_documents(), 0, 'running it again changes nothing');

select * from finish();
rollback;
