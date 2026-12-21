-- Slice 2.2.3 (story 2.2, #45): submit_captain_application ("Send for checking"),
-- the new columns and the updated_at trigger. Every role: anon, own user, other
-- user, no 2-step, pending session, admin. Run with `npx supabase test db`.
-- One transaction, rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- ── Fixtures (as the owner, which bypasses RLS) ───────────────────────────────
insert into public.users (id, display_name, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Admin', 'active'),
  ('00000000-0000-0000-0000-00000000000a', 'Juana A-Test', 'active'),
  ('00000000-0000-0000-0000-00000000000b', 'Juana B-Test', 'active'),
  ('00000000-0000-0000-0000-00000000000c', 'Juana C-Test', 'active'),
  ('00000000-0000-0000-0000-00000000000d', 'Juana D-Test', 'active');
insert into public.user_identities (provider, external_id, user_id) values
  ('clerk', 'user_admin', '00000000-0000-0000-0000-0000000000a1'),
  ('clerk', 'user_a', '00000000-0000-0000-0000-00000000000a'),
  ('clerk', 'user_b', '00000000-0000-0000-0000-00000000000b'),
  ('clerk', 'user_c', '00000000-0000-0000-0000-00000000000c'),
  ('clerk', 'user_d', '00000000-0000-0000-0000-00000000000d');
insert into public.user_roles (user_id, role, barangay_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', null);

create temp table brgy as
  select b.id, b.name, c.name as city, row_number() over (order by b.psgc_code) as n
  from public.barangays b join public.cities c on c.id = b.city_id;
-- A and B unfinished, C already sent; D has no application. Made a day ago (updated_at too).
create temp table apps (k text primary key, n integer, app_id uuid, user_id uuid, status public.captain_application_status);
insert into apps values
  ('a', 1, 'aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-00000000000a', 'unfinished'),
  ('b', 2, 'bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-0000-0000-00000000000b', 'unfinished'),
  ('c', 3, 'cccccccc-0000-4000-8000-000000000003', '00000000-0000-0000-0000-00000000000c', 'awaiting_check');
insert into public.captain_invites (id, barangay_id, full_name, email, language, code_hash, status, expires_at, created_by, send_id)
select gen_random_uuid(), b.id, 'Juana Test', x.k || '@example.com', 'en', encode(extensions.digest(x.k, 'sha256'), 'hex'), 'used', now() + interval '7 days',
       '00000000-0000-0000-0000-0000000000a1', gen_random_uuid()
from apps x join brgy b on b.n = x.n;
insert into public.captain_applications (id, invite_id, barangay_id, user_id, status, submitted_at, attested_at, created_at, updated_at)
select x.app_id, ci.id, ci.barangay_id, x.user_id, x.status,
       case when x.status = 'awaiting_check' then now() - interval '2 hours' end,
       case when x.status = 'awaiting_check' then now() - interval '2 hours' end,
       now() - interval '1 day', now() - interval '1 day'
from apps x join brgy b on b.n = x.n join public.captain_invites ci on ci.barangay_id = b.id;

-- A file in the bucket (as Storage would store it) and its document row.
create function pg_temp.doc(app uuid, kind public.proof_document_kind, n integer, age interval default '0', in_bucket boolean default true)
returns void language plpgsql as $$
declare
  path text := app::text || '/' || kind::text || '-00000000-0000-4000-8000-' || lpad(n::text, 12, '0') || '.jpg';
begin
  if in_bucket then
    insert into storage.objects (bucket_id, name, metadata, created_at)
    values ('proof-of-office', path, jsonb_build_object('mimetype', 'image/jpeg', 'size', 2048), now() - age);
  end if;
  insert into public.application_documents (application_id, kind, storage_path, mime_type, size_bytes, created_at)
  values (app, kind, path, 'image/jpeg', 2048, now() - age);
end
$$;

create function pg_temp.as_user(sub text, fva jsonb default '[0, 0]', sts text default 'active') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', sub, 'role', 'authenticated', 'fva', fva, 'sts', sts)::text, true);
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
create function pg_temp.status(k text) returns text language sql as $$
  select a.status::text from public.captain_applications a join apps x on x.app_id = a.id where x.k = $1;
$$;
grant select on apps, brgy to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── Structure ─────────────────────────────────────────────────────────────────
select has_column('public', 'captain_applications', 'submitted_at', 'applications have the time sent');
select has_column('public', 'captain_applications', 'attested_at', 'applications have the time attested');
select has_trigger('public', 'captain_applications', 'captain_applications_touch_updated_at', 'updated_at follows every update');
select ok(
  (select p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p
   where p.oid = 'public.submit_captain_application(boolean)'::regprocedure),
  'submit_captain_application is security definer with an empty search_path');
select ok(
  has_function_privilege('authenticated', 'public.submit_captain_application(boolean)', 'execute')
  and not has_function_privilege('anon', 'public.submit_captain_application(boolean)', 'execute')
  and not has_function_privilege('service_role', 'public.submit_captain_application(boolean)', 'execute'),
  'only signed-in accounts may send an application');
select ok(
  (select p.proconfig = array['search_path=""'] from pg_proc p where p.oid = 'app.touch_updated_at()'::regprocedure)
  and not has_function_privilege('authenticated', 'app.touch_updated_at()', 'execute'),
  'the trigger function has an empty search_path and no direct callers');

-- ── Fixtures for the sends ────────────────────────────────────────────────────
-- A: only an oath at first. B: an ID 23h30m old and an oath whose file is gone.
select pg_temp.doc('aaaaaaaa-0000-4000-8000-000000000001', 'oath', 1);
select pg_temp.doc('bbbbbbbb-0000-4000-8000-000000000002', 'id', 2, interval '23 hours 30 minutes');
select pg_temp.doc('bbbbbbbb-0000-4000-8000-000000000002', 'oath', 3, '0', false);

-- The hint of submit_captain_application's refusal (throws_ok can't read hints).
create function pg_temp.refusal_hint() returns text language plpgsql as $f$
declare h text;
begin
  perform public.submit_captain_application(true);
  return null;
exception when insufficient_privilege then
  get stacked diagnostics h = pg_exception_hint;
  return h;
end
$f$;
grant execute on function pg_temp.refusal_hint() to authenticated;

-- ── Who may call ──────────────────────────────────────────────────────────────
select pg_temp.as_anon();
select throws_ok($$ select * from public.submit_captain_application(true) $$, '42501', null, 'anon cannot send');

select pg_temp.as_user('user_a', '[0, -1]');
select throws_ok($$ select * from public.submit_captain_application(true) $$, '42501', null, 'no 2-step: refused');
select is(pg_temp.refusal_hint(), 'session_required', 'no 2-step: the refusal carries the hint session_required (a missing grant has none)');

select pg_temp.as_user('user_a', '[0, 0]', 'pending');
select throws_ok($$ select * from public.submit_captain_application(true) $$, '42501', null, 'a pending session (2-step not set up): refused');

select pg_temp.as_user('user_admin');
select is((select outcome from public.submit_captain_application(true)), 'not_open', 'an admin has no application to send');

select pg_temp.as_user('user_d');
select is((select outcome from public.submit_captain_application(true)), 'not_open', 'an account without an application: not_open');

-- ── Refusals leave the application unfinished ─────────────────────────────────
select pg_temp.as_user('user_a');
select is((select outcome from public.submit_captain_application(false)), 'not_attested', 'no attestation tick: not_attested');
select is((select outcome from public.submit_captain_application(null)), 'not_attested', 'a missing tick counts as not ticked');
select is((select outcome from public.submit_captain_application(true)), 'id_missing', 'no government ID: id_missing');
select pg_temp.as_owner();
select is(pg_temp.status('a'), 'unfinished', 'refused sends change nothing');

select pg_temp.as_user('user_b');
select is(
  (select row(outcome, kinds)::text from public.submit_captain_application(true)),
  row('files_expired', array['id', 'oath']::public.proof_document_kind[])::text,
  'a file older than 23 hours and a file already gone: files_expired names both');
select pg_temp.as_owner();
select is(pg_temp.status('b'), 'unfinished', 'B stays unfinished');

-- ── A sends ───────────────────────────────────────────────────────────────────
select pg_temp.doc('aaaaaaaa-0000-4000-8000-000000000001', 'id', 4, interval '22 hours 50 minutes');
select pg_temp.as_user('user_a');
select is(
  (select row(outcome, kinds, application_id, barangay_name, city_name)::text from public.submit_captain_application(true)),
  (select row('sent', null::public.proof_document_kind[], 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, b.name, b.city)::text from brgy b where b.n = 1),
  'ID and oath under 23 hours old: sent, with the application, barangay and city for the email');
select pg_temp.as_owner();
select is(pg_temp.status('a'), 'awaiting_check', 'A is awaiting the admin check');
select ok(
  (select submitted_at = now() and attested_at = now() and updated_at = now()
   from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'sent and attested now; the trigger moved updated_at');

select pg_temp.as_user('user_a');
select is(
  (select row(outcome, barangay_name)::text from public.submit_captain_application(true)),
  (select row('already_sent', b.name)::text from brgy b where b.n = 1),
  'sending again (a retry): already_sent, nothing changes');
select is(
  (select public.reserve_proof_upload('proclamation', 'aaaaaaaa-0000-4000-8000-000000000001/proclamation-00000000-0000-4000-8000-000000000009.jpg')),
  'not_open',
  'after sending, no new uploads');

-- ── Other users ───────────────────────────────────────────────────────────────
select pg_temp.as_user('user_c');
select is(
  (select row(outcome, sent_at)::text from public.submit_captain_application(true)),
  (select row('already_sent', submitted_at)::text from public.captain_applications where id = 'cccccccc-0000-4000-8000-000000000003'),
  'C only ever reaches their own application');
select pg_temp.as_owner();
select is(pg_temp.status('b'), 'unfinished', 'nobody''s send touched B');

-- An applicant reads their own sent time; another applicant doesn't see it.
select pg_temp.as_user('user_a');
select ok(
  (select submitted_at is not null from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'A reads their own time sent');
select pg_temp.as_user('user_b');
select is(
  (select count(*)::integer from public.captain_applications where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  0,
  'B cannot read A''s application');

select * from finish();
rollback;
