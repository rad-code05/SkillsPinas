-- Slice 2.1.1 (story 2.1, #44): resend, revoke, captain_invite_events (which admin,
-- when), send ids, the sent-invites list and 20 invites or resends per admin per
-- hour. Run with `npx supabase test db`. One transaction, rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

-- ── Fixtures (as the owner, which bypasses RLS) ───────────────────────────────
insert into public.users (id, display_name, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Admin', 'active'),
  ('00000000-0000-0000-0000-0000000000a2', 'Other Admin', 'active'),
  ('00000000-0000-0000-0000-0000000000b1', 'Test Resident', 'active'),
  ('00000000-0000-0000-0000-0000000000c1', 'Test Captain', 'active');
insert into public.user_identities (provider, external_id, user_id) values
  ('clerk', 'user_admin', '00000000-0000-0000-0000-0000000000a1'),
  ('clerk', 'user_admin2', '00000000-0000-0000-0000-0000000000a2'),
  ('clerk', 'user_resident', '00000000-0000-0000-0000-0000000000b1'),
  ('clerk', 'user_captain', '00000000-0000-0000-0000-0000000000c1');

-- Barangays of one city, by PSGC order; k = their role in this test.
create temp table t (k text primary key, id uuid);
insert into t select 'b' || n, id from (
  select id, row_number() over (order by psgc_code) as n from public.barangays where psgc_code like '1606724%'
) x where n <= 8;
grant select on t to authenticated, anon;

insert into public.user_roles (user_id, role, barangay_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', null),
  ('00000000-0000-0000-0000-0000000000a2', 'admin', null),
  ('00000000-0000-0000-0000-0000000000b1', 'resident', null);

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
create function pg_temp.as_admin() returns void language sql as $$
  select set_config('request.jwt.claims', '{"sub":"user_admin","role":"authenticated","fva":[3,3],"sts":"active"}', true);
  select set_config('role', 'authenticated', true);
$$;
grant execute on function pg_temp.as_user(jsonb), pg_temp.as_anon(), pg_temp.as_owner(), pg_temp.as_admin() to anon, authenticated;

-- Results kept between steps (temp tables the client role may write).
create temp table made (invite_id uuid, send_id uuid, code text, expires_at timestamptz);
create temp table resent (invite_id uuid, send_id uuid, code text, expires_at timestamptz, full_name text, email text, language text, barangay_name text, city_name text);
create temp table listed (invite_id uuid, full_name text, email text, barangay_name text, city_name text, is_test boolean, status text, sent_at timestamptz, expires_at timestamptz, total_count bigint);
grant all on made, resent, listed to authenticated, anon;

-- ── Structure ─────────────────────────────────────────────────────────────────
select ok((select relrowsecurity from pg_class where oid = 'public.captain_invite_events'::regclass), 'events: RLS is on');
select ok(not has_table_privilege('authenticated', 'public.captain_invite_events', 'insert')
      and not has_table_privilege('authenticated', 'public.captain_invite_events', 'update')
      and not has_table_privilege('authenticated', 'public.captain_invite_events', 'delete'),
  'signed-in users cannot write events directly');
select ok(not has_table_privilege('anon', 'public.captain_invite_events', 'select'), 'anon cannot read events');
select ok(
  (select bool_and(p.prosecdef and p.proconfig = array['search_path=""']) from pg_proc p
   where p.oid in ('public.admin_resend_captain_invite(uuid)'::regprocedure, 'public.admin_revoke_captain_invite(uuid)'::regprocedure,
                   'public.admin_mark_captain_invite_sent(uuid)'::regprocedure)),
  'resend, revoke and mark-sent are security definer with an empty search_path');
select ok(
  (select not p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p
   where p.oid = 'public.admin_list_captain_invites(integer)'::regprocedure),
  'the list is security invoker with an empty search_path');
select ok(not has_function_privilege('anon', 'public.admin_resend_captain_invite(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.admin_revoke_captain_invite(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.admin_list_captain_invites(integer)', 'execute'),
  'anon cannot run resend, revoke or the list');
select ok(not has_function_privilege('authenticated', 'app.claim_captain_invite_send()', 'execute')
      and not has_function_privilege('authenticated', 'app.new_captain_invite_code()', 'execute'),
  'signed-in users cannot run the internal helpers');

-- ── Create records an event and a send id ────────────────────────────────────
select pg_temp.as_admin();
insert into made select * from public.admin_create_captain_invite((select id from t where k='b1'), 'Juan Cruz-Test', 'juan@example.com', 'en');
select pg_temp.as_owner();
select is((select send_id from public.captain_invites where id = (select invite_id from made)), (select send_id from made),
  'the invite keeps the send id it returned');
select is((select action::text || '|' || admin_id::text from public.captain_invite_events where id = (select send_id from made)),
  'created|00000000-0000-0000-0000-0000000000a1', 'the send id is the "created" event, with the admin');
select ok((select created_at = now() from public.captain_invite_events where id = (select send_id from made)),
  'the event records when');

-- ── Who may not resend, revoke or list ───────────────────────────────────────
select pg_temp.as_user('{"sub":"user_resident","role":"authenticated","fva":[3,3]}');
select throws_ok(format('select * from public.admin_resend_captain_invite(%L)', (select invite_id from made)), '42501', null, 'a resident cannot resend');
select throws_ok(format('select public.admin_revoke_captain_invite(%L)', (select invite_id from made)), '42501', null, 'a resident cannot revoke');
select throws_ok('select * from public.admin_list_captain_invites(1)', '42501', null, 'a resident cannot list invites');
select is((select count(*)::int from public.captain_invite_events), 0, 'a resident reads no events');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,3],"sts":"pending"}');
select throws_ok(format('select * from public.admin_resend_captain_invite(%L)', (select invite_id from made)), '42501', null, 'an admin with a pending session cannot resend');
select throws_ok(format('select public.admin_revoke_captain_invite(%L)', (select invite_id from made)), '42501', null, 'an admin with a pending session cannot revoke');
select throws_ok('select * from public.admin_list_captain_invites(1)', '42501', null, 'an admin with a pending session cannot list');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,-1]}');
select throws_ok(format('select * from public.admin_resend_captain_invite(%L)', (select invite_id from made)), '42501', null, 'an admin without 2-step cannot resend');
select pg_temp.as_anon();
select throws_ok(format('select * from public.admin_resend_captain_invite(%L)', (select invite_id from made)), '42501', null, 'anon cannot resend');

-- ── Mark sent takes the latest send id only ──────────────────────────────────
select pg_temp.as_admin();
select lives_ok(format('select public.admin_mark_captain_invite_sent(%L)', (select send_id from made)), 'the admin marks the send delivered');
select throws_ok(format('select public.admin_mark_captain_invite_sent(%L)', (select invite_id from made)), '22023', null,
  'an invite id is not a send id');

-- ── Resend: new code, old one dead, new 7 days, Not sent until marked ────────
select pg_temp.as_owner();
update public.captain_invites set expires_at = now() + interval '1 day' where id = (select invite_id from made);
create temp table before as select code_hash from public.captain_invites where id = (select invite_id from made);
select pg_temp.as_user('{"sub":"user_admin2","role":"authenticated","fva":[3,3],"sts":"active"}');
insert into resent select * from public.admin_resend_captain_invite((select invite_id from made));
select pg_temp.as_owner();
select is((select code_hash from public.captain_invites where id = (select invite_id from made)),
  (select encode(extensions.digest(code, 'sha256'), 'hex') from resent), 'resend stores the new code''s hash');
select isnt((select code_hash from public.captain_invites where id = (select invite_id from made)), (select code_hash from before),
  'the old code no longer matches');
select ok((select code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$' and code <> (select code from made) from resent), 'the new code is a fresh 10-character code');
select ok((select expires_at between now() + interval '7 days' - interval '1 minute' and now() + interval '7 days'
   from public.captain_invites where id = (select invite_id from made)), 'resend gives a new 7 days');
select is((select status::text || '|' || coalesce(sent_at::text, 'none') from public.captain_invites where id = (select invite_id from made)),
  'not_sent|none', 'a resent invite is Not sent until its email goes out');
select is((select full_name || '|' || email || '|' || language || '|' || barangay_name || '|' || city_name from resent),
  (select 'Juan Cruz-Test|juan@example.com|en|' || b.name || '|' || c.name from public.barangays b join public.cities c on c.id = b.city_id
   where b.id = (select id from t where k = 'b1')), 'resend returns what the email needs');
select is((select action::text || '|' || admin_id::text from public.captain_invite_events where id = (select send_id from resent)),
  'resent|00000000-0000-0000-0000-0000000000a2', 'the resend is recorded with the admin who did it');
select pg_temp.as_admin();
select throws_ok(format('select public.admin_mark_captain_invite_sent(%L)', (select send_id from made)), '22023', null,
  'the first send can no longer mark the invite sent');
select lives_ok(format('select public.admin_mark_captain_invite_sent(%L)', (select send_id from resent)), 'the resend''s send id marks it sent');

-- Resend also works on a Not sent invite and on an expired one.
insert into made select * from public.admin_create_captain_invite((select id from t where k='b2'), 'Maria Santos-Test', 'maria@example.com', 'tl');
select lives_ok(format('select * from public.admin_resend_captain_invite(%L)', (select id from public.captain_invites where email = 'maria@example.com')),
  'a Not sent invite can be resent');
select pg_temp.as_owner();
update public.captain_invites set status = 'sent', expires_at = now() - interval '1 second' where id = (select id from public.captain_invites where email = 'juan@example.com');
select pg_temp.as_admin();
select lives_ok(format('select * from public.admin_resend_captain_invite(%L)', (select id from public.captain_invites where email = 'juan@example.com')),
  'an expired invite can be resent');

-- ── Resend refusals ──────────────────────────────────────────────────────────
select throws_ok(format('select * from public.admin_resend_captain_invite(%L)', gen_random_uuid()), '22023', null, 'resend: unknown invite');
select pg_temp.as_owner();
insert into public.captain_invites (barangay_id, full_name, email, language, code_hash, expires_at, created_by, send_id, status) values
  ((select id from t where k='b3'), 'Used One', 'used@example.com', 'en', repeat('a', 64), now() + interval '7 days', '00000000-0000-0000-0000-0000000000a1', gen_random_uuid(), 'used'),
  ((select id from t where k='b4'), 'Old Expired', 'old@example.com', 'en', repeat('b', 64), now() - interval '1 day', '00000000-0000-0000-0000-0000000000a1', gen_random_uuid(), 'expired'),
  ((select id from t where k='b4'), 'New Open', 'newopen@example.com', 'en', repeat('c', 64), now() + interval '7 days', '00000000-0000-0000-0000-0000000000a1', gen_random_uuid(), 'sent'),
  ((select id from t where k='b5'), 'Has Captain Now', 'cap@example.com', 'en', repeat('d', 64), now() - interval '1 day', '00000000-0000-0000-0000-0000000000a1', gen_random_uuid(), 'expired');
insert into public.user_roles (user_id, role, barangay_id) values ('00000000-0000-0000-0000-0000000000c1', 'captain', (select id from t where k='b5'));
select pg_temp.as_admin();
select throws_ok(format('select * from public.admin_resend_captain_invite(%L)', (select id from public.captain_invites where email = 'used@example.com')),
  'P0001', 'used or revoked invites can''t be resent', 'a used invite cannot be resent');
select throws_ok(format('select * from public.admin_resend_captain_invite(%L)', (select id from public.captain_invites where email = 'old@example.com')),
  'P0001', 'barangay has another open invite', 'an expired invite cannot come back while another is open for its barangay');
select throws_ok(format('select * from public.admin_resend_captain_invite(%L)', (select id from public.captain_invites where email = 'cap@example.com')),
  'P0001', 'barangay already has a captain', 'an invite cannot be resent once the barangay has a captain');

-- ── Revoke ───────────────────────────────────────────────────────────────────
select lives_ok(format('select public.admin_revoke_captain_invite(%L)', (select id from public.captain_invites where email = 'newopen@example.com')),
  'the admin revokes an open invite');
select pg_temp.as_owner();
select is((select status::text from public.captain_invites where email = 'newopen@example.com'), 'revoked', 'it is revoked');
select is((select e.action::text || '|' || e.admin_id::text from public.captain_invite_events e
   join public.captain_invites ci on ci.id = e.invite_id where ci.email = 'newopen@example.com'),
  'revoked|00000000-0000-0000-0000-0000000000a1', 'the revoke is recorded with the admin');
select pg_temp.as_admin();
select throws_ok(format('select public.admin_revoke_captain_invite(%L)', (select id from public.captain_invites where email = 'newopen@example.com')),
  'P0001', 'only open invites can be revoked', 'a revoked invite cannot be revoked again');
select throws_ok(format('select * from public.admin_resend_captain_invite(%L)', (select id from public.captain_invites where email = 'newopen@example.com')),
  'P0001', 'used or revoked invites can''t be resent', 'a revoked invite cannot be resent');
select throws_ok(format('select public.admin_revoke_captain_invite(%L)', gen_random_uuid()), '22023', null, 'revoke: unknown invite');
select pg_temp.as_owner();
update public.captain_invites set status = 'sent', expires_at = now() - interval '1 second' where email = 'maria@example.com';
select pg_temp.as_admin();
select throws_ok(format('select public.admin_revoke_captain_invite(%L)', (select id from public.captain_invites where email = 'maria@example.com')),
  'P0001', 'only open invites can be revoked', 'an open invite past its date (shown Expired) cannot be revoked');
select pg_temp.as_owner();
select is((select status::text from public.captain_invites where email = 'maria@example.com'), 'sent', 'it stays as it was');
select pg_temp.as_admin();
select ok((select count(*) >= 6 from public.captain_invite_events), 'the admin reads the events');

-- ── The list ─────────────────────────────────────────────────────────────────
insert into listed select * from public.admin_list_captain_invites(1);
select is((select count(*)::int from listed), 6, 'the list shows every invite');
select is((select total_count from listed limit 1), 6::bigint, 'with the total');
select is((select status from listed where email = 'old@example.com'), 'expired', 'a stored expired invite shows expired');
select is((select status from listed where email = 'newopen@example.com'), 'revoked', 'a revoked invite shows revoked');
select pg_temp.as_owner();
update public.captain_invites set status = 'sent', expires_at = now() - interval '1 second' where email = 'maria@example.com';
select pg_temp.as_admin();
select is((select status from public.admin_list_captain_invites(1) where email = 'maria@example.com'), 'expired',
  'an open invite past expires_at shows expired');
select throws_ok('select * from public.admin_list_captain_invites(0)', '22023', null, 'page 0 is refused');
select is((select bool_or(is_test) from listed), false, 'invites to real barangays are not marked test');
-- Slice 2.3.0: an invite to a test place says so (the "Test" chip in Sent invites).
select pg_temp.as_owner();
insert into public.captain_invites (barangay_id, full_name, email, language, code_hash, status, expires_at, created_by, send_id)
select b.id, 'Test Place', 'testplace@example.com', 'en', encode(extensions.digest('testplace', 'sha256'), 'hex'), 'revoked',
       now() + interval '7 days', '00000000-0000-0000-0000-0000000000a1', gen_random_uuid()
from public.barangays b where b.psgc_code = '9901301001';
select pg_temp.as_admin();
select is((select is_test from public.admin_list_captain_invites(1) where email = 'testplace@example.com'), true,
  'an invite to a test barangay is marked test');

-- ── At most 20 invites or resends per admin per hour ─────────────────────────
-- So far admin a1 made 2 invites and 2 resends (4) and 1 revoke. Make it 19 in the
-- last hour, plus an event 61 minutes old: the 20th must still go through, which
-- proves neither the revoke nor the old event counts.
select pg_temp.as_owner();
insert into public.captain_invite_events (invite_id, action, admin_id)
  select (select id from public.captain_invites where email = 'juan@example.com'), 'resent', '00000000-0000-0000-0000-0000000000a1' from generate_series(1, 15);
insert into public.captain_invite_events (invite_id, action, admin_id, created_at) values
  ((select id from public.captain_invites where email = 'juan@example.com'), 'created', '00000000-0000-0000-0000-0000000000a1', now() - interval '61 minutes');
select pg_temp.as_admin();
select lives_ok(format('select * from public.admin_resend_captain_invite(%L)', (select id from public.captain_invites where email = 'juan@example.com')),
  'the 20th resend in an hour goes through');
select throws_ok(format('select * from public.admin_resend_captain_invite(%L)', (select id from public.captain_invites where email = 'juan@example.com')),
  'P0001', 'at most 20 invites or resends per hour', 'the 21st resend in an hour is refused');
select throws_ok($$select * from public.admin_create_captain_invite((select id from t where k='b6'), 'Pedro Reyes-Test', 'pedro@example.com', 'en')$$,
  'P0001', 'at most 20 invites or resends per hour', 'the 21st invite in an hour is refused');
select pg_temp.as_user('{"sub":"user_admin2","role":"authenticated","fva":[3,3],"sts":"active"}');
select lives_ok($$select * from public.admin_create_captain_invite((select id from t where k='b6'), 'Pedro Reyes-Test', 'pedro@example.com', 'en')$$,
  'another admin still can: the limit is per admin');

select * from finish();
rollback;
