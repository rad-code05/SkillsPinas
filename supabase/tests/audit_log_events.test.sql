-- Slice P.1.1 (#76): the audit log (append-only, field names only), product events,
-- app.is_helpdesk() / app.is_staff(), and the daily cleanup's events retention.
-- Run with `npx supabase test db`. One transaction, rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(80);

-- ── Fixtures (as the owner, which bypasses RLS) ───────────────────────────────
insert into public.users (id, display_name, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Admin', 'active'),
  ('00000000-0000-0000-0000-0000000000b1', 'Test User', 'active'),
  ('00000000-0000-0000-0000-0000000000c1', 'Test Helpdesk', 'active');
insert into public.user_identities (provider, external_id, user_id) values
  ('clerk', 'user_admin', '00000000-0000-0000-0000-0000000000a1'),
  ('clerk', 'user_plain', '00000000-0000-0000-0000-0000000000b1'),
  ('clerk', 'user_helpdesk', '00000000-0000-0000-0000-0000000000c1');
insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'user'),
  ('00000000-0000-0000-0000-0000000000c1', 'helpdesk');

insert into public.events (at, kind, role, count) values
  (now() - interval '14 months', 'sign_up', 'user', 1),
  (now() - interval '12 months', 'sign_up', 'user', 1),
  (now(), 'search', null, 3);

create function pg_temp.as_user(claims jsonb) returns void language sql as $$
  select set_config('request.jwt.claims', claims::text, true);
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
grant execute on function pg_temp.as_user(jsonb), pg_temp.as_anon(), pg_temp.as_service(), pg_temp.as_owner()
  to anon, authenticated, service_role;

-- The newest log rows, as the owner sees them.
create function pg_temp.last_audit() returns setof public.audit_log language sql as $$
  select * from public.audit_log order by id desc limit 1
$$;

-- ── audit_log: structure and grants ──────────────────────────────────────────
select has_table('public', 'audit_log', 'audit_log exists');
select ok((select relrowsecurity from pg_class where oid = 'public.audit_log'::regclass), 'audit_log has RLS on');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'audit_log'), 0,
  'audit_log has no policy: no Data API role reads it');
select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema = 'public' and table_name = 'audit_log' and grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')),
  0, 'audit_log: no grant to anon, authenticated, service_role or public');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proname in ('write_audit', 'audit_row')
     and (has_function_privilege('authenticated', p.oid, 'execute')
       or has_function_privilege('anon', p.oid, 'execute')
       or has_function_privilege('service_role', p.oid, 'execute'))),
  0, 'no Data API role can run app.write_audit() or app.audit_row()');

-- ── audit_log: append-only, for everyone ─────────────────────────────────────
insert into public.users (id, display_name) values ('00000000-0000-0000-0000-0000000000d1', 'Someone');
select throws_ok($$update public.audit_log set action = 'forged'$$, '42501', 'audit_log is append-only',
  'not even the owner can update the log');
select throws_ok($$delete from public.audit_log$$, '42501', 'audit_log is append-only',
  'not even the owner can delete from the log');
select throws_ok($$delete from public.audit_log where id = -1$$, '42501', 'audit_log is append-only',
  'a delete that matches no row fails too (statement trigger)');
select throws_ok($$truncate public.audit_log$$, '42501', 'audit_log is append-only',
  'not even the owner can truncate the log');

select pg_temp.as_user('{"sub":"user_admin","fva":[0,0],"sts":"active"}');
select throws_ok($$select * from public.audit_log$$, '42501', null, 'an admin cannot read the log directly');
select throws_ok($$insert into public.audit_log (via, action, table_name) values ('app', 'forged', 'users')$$,
  '42501', null, 'an admin cannot write the log');
select throws_ok($$update public.audit_log set action = 'forged'$$, '42501', null, 'an admin cannot update the log');
select throws_ok($$delete from public.audit_log$$, '42501', null, 'an admin cannot delete from the log');
select throws_ok($$truncate public.audit_log$$, '42501', null, 'an admin cannot truncate the log');
select throws_ok($$select app.write_audit('forged', 'users', null)$$, '42501', null,
  'an admin cannot call app.write_audit()');

select pg_temp.as_anon();
select throws_ok($$select * from public.audit_log$$, '42501', null, 'anon cannot read the log');
select throws_ok($$insert into public.audit_log (via, action, table_name) values ('app', 'forged', 'users')$$,
  '42501', null, 'anon cannot write the log');

select pg_temp.as_service();
select throws_ok($$select * from public.audit_log$$, '42501', null, 'the secret key cannot read the log');
select throws_ok($$insert into public.audit_log (via, action, table_name) values ('system', 'forged', 'users')$$,
  '42501', null, 'the secret key cannot write the log');
select throws_ok($$update public.audit_log set action = 'forged'$$, '42501', null, 'the secret key cannot update the log');
select throws_ok($$delete from public.audit_log$$, '42501', null, 'the secret key cannot delete from the log');
select throws_ok($$truncate public.audit_log$$, '42501', null, 'the secret key cannot truncate the log');
select pg_temp.as_owner();

-- ── The trigger: field names, allow-listed values only ───────────────────────
-- The insert above (d1), by the owner with no request: a migration.
select is((select via || ' ' || action || ' ' || table_name || ' ' || record_id from pg_temp.last_audit() where table_name = 'users'),
  'migration insert users 00000000-0000-0000-0000-0000000000d1', 'an insert is logged: via, action, table, record');
select is((select changed_fields from pg_temp.last_audit()), array['created_at', 'display_name', 'id', 'status'],
  'an insert names the fields it set');
select is((select new_values from pg_temp.last_audit())::jsonb ? 'display_name', false,
  'a name is never kept as a value');
select is((select new_values ->> 'status' from pg_temp.last_audit()), 'active',
  'an allow-listed field''s value is kept (status)');
select is((select old_values from pg_temp.last_audit()), null, 'an insert has no old values');
select is((select actor_user_id from pg_temp.last_audit()), null, 'a migration has no actor');

update public.users set display_name = 'Someone Else' where id = '00000000-0000-0000-0000-0000000000d1';
select is((select changed_fields from pg_temp.last_audit()), array['display_name'],
  'an update names only the field that changed');
select ok((select old_values is null and new_values is null from pg_temp.last_audit()),
  'a changed name leaves no value in the log');
select is(
  (select count(*)::int from public.audit_log where old_values::text like '%Someone%' or new_values::text like '%Someone%'),
  0, 'the name appears nowhere in the log');

create temp table before_noop as select count(*)::int n from public.audit_log;
update public.users set display_name = 'Someone Else' where id = '00000000-0000-0000-0000-0000000000d1';
select is((select count(*)::int from public.audit_log), (select n from before_noop),
  'an update that changes nothing writes no row');

-- A signed-in admin's change (as the app would, through a definer function later):
-- the claims name the actor, whatever role runs the statement.
select set_config('request.jwt.claims', '{"sub":"user_admin","fva":[0,0],"sts":"active"}', true);
update public.users set status = 'disabled' where id = '00000000-0000-0000-0000-0000000000d1';
select is((select via || ' ' || actor_user_id || ' ' || actor_role from pg_temp.last_audit()),
  'app 00000000-0000-0000-0000-0000000000a1 admin', 'a signed-in request: via app, the actor and their role');
select is((select old_values ->> 'status' || ' → ' || (new_values ->> 'status') from pg_temp.last_audit()),
  'active → disabled', 'a status change keeps the before and after values');

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d1', 'worker');
select is((select via || ' ' || action || ' ' || table_name from pg_temp.last_audit()), 'system insert user_roles',
  'the secret key: via system');
select is((select new_values ->> 'role' from pg_temp.last_audit()), 'worker', 'a role''s value is kept');
select set_config('request.jwt.claims', '{"role":"anon"}', true);
update public.users set status = 'active' where id = '00000000-0000-0000-0000-0000000000d1';
select is((select via || ' ' || coalesce(actor_user_id::text, 'no actor') from pg_temp.last_audit()), 'app no actor',
  'a visitor''s request (claims, no sub): via app, no actor, never migration');
select set_config('request.jwt.claims', '', true);

delete from public.user_roles where user_id = '00000000-0000-0000-0000-0000000000d1' and role = 'worker';
select is((select action || ' ' || cardinality(changed_fields) from pg_temp.last_audit()), 'delete 0',
  'a delete names no fields');
select is((select old_values ->> 'role' from pg_temp.last_audit()), 'worker',
  'a delete keeps the allow-listed values it removed');

update public.barangays set is_test = true where psgc_code = '1606724048';
select is((select table_name || ' ' || changed_fields::text || ' ' || (new_values ->> 'is_test') from pg_temp.last_audit()),
  'barangays {is_test} true', 'barangays are audited too');

select is(
  (select array_agg(event_object_table::text order by event_object_table::text) from information_schema.triggers
   where trigger_schema = 'public' and action_statement like '%app.audit_row(%' and event_manipulation = 'INSERT'),
  array['barangays', 'user_roles', 'users'], 'the audited tables today: users, user_roles, barangays');
select throws_ok($$select app.write_audit('Not A Code', 'users', null)$$, '23514', null,
  'an action must be a lower-case code');
select throws_ok($$select app.write_audit('verified', 'users', null, '{}', null, null, 'Free text reason')$$, '23514', null,
  'a reason must be a code, never free text');

-- ── events ───────────────────────────────────────────────────────────────────
select has_table('public', 'events', 'events exists');
select ok((select relrowsecurity from pg_class where oid = 'public.events'::regclass), 'events has RLS on');
select throws_ok($$insert into public.events (kind) values ('visit')$$, '23514', null, 'an unknown kind is refused');
select throws_ok($$insert into public.events (kind, skill_slug) values ('search', 'Plumbing Work')$$, '23514', null,
  'a skill is a slug, never free text');

select pg_temp.as_user('{"sub":"user_admin","fva":[0,0],"sts":"active"}');
select is((select count(*)::int from public.events), 3, 'an admin reads the events');
select throws_ok($$insert into public.events (kind) values ('search')$$, '42501', null, 'an admin cannot write events');
select throws_ok($$delete from public.events$$, '42501', null, 'an admin cannot delete events');
select pg_temp.as_user('{"sub":"user_admin","fva":[0,-1],"sts":"active"}');
select is((select count(*)::int from public.events), 0, 'an admin without a verified second factor reads none');
select pg_temp.as_user('{"sub":"user_helpdesk","fva":[0,0],"sts":"active"}');
select is((select count(*)::int from public.events), 0, 'a helpdesk member reads none');
select pg_temp.as_user('{"sub":"user_plain","fva":[0,0],"sts":"active"}');
select is((select count(*)::int from public.events), 0, 'a user reads none');
select throws_ok($$insert into public.events (kind) values ('search')$$, '42501', null, 'a user cannot write events');
select pg_temp.as_anon();
select throws_ok($$select * from public.events$$, '42501', null, 'anon cannot read events');
select throws_ok($$insert into public.events (kind) values ('search')$$, '42501', null, 'anon cannot write events');
select pg_temp.as_service();
select throws_ok($$insert into public.events (kind) values ('verified')$$, '42501', null,
  'the secret key cannot forge events');

-- ── The daily cleanup: events kept 13 months ─────────────────────────────────
select is(public.cleanup_daily(), 1, 'cleanup_daily() deletes the one event older than 13 months');
select pg_temp.as_owner();
select is((select count(*)::int from public.events), 2, 'the newer events stay');
select ok(not has_function_privilege('authenticated', 'public.cleanup_daily()', 'execute')
  and not has_function_privilege('anon', 'public.cleanup_daily()', 'execute'),
  'only the secret key runs the cleanup');

-- ── app.is_helpdesk() and app.is_staff() ─────────────────────────────────────
select pg_temp.as_user('{"sub":"user_helpdesk","fva":[0,0],"sts":"active"}');
select is(array[app.is_helpdesk(), app.is_staff(), app.is_admin()], array[true, true, false],
  'a helpdesk member with 2-step: helpdesk and staff, not admin');
select pg_temp.as_user('{"sub":"user_helpdesk","fva":[0,-1],"sts":"active"}');
select is(array[app.is_helpdesk(), app.is_staff()], array[false, false],
  'a helpdesk member without a verified second factor: neither');
select pg_temp.as_user('{"sub":"user_helpdesk","fva":[0,0],"sts":"pending"}');
select is(array[app.is_helpdesk(), app.is_staff()], array[false, false],
  'a helpdesk member with a pending session: neither');
select pg_temp.as_user('{"sub":"user_admin","fva":[0,0],"sts":"active"}');
select is(array[app.is_helpdesk(), app.is_staff()], array[false, true], 'an admin: staff, not helpdesk');
select pg_temp.as_user('{"sub":"user_plain","fva":[0,0],"sts":"active"}');
select is(array[app.is_helpdesk(), app.is_staff()], array[false, false], 'a user: neither');

-- ── Dropped in P.1.1 stays dropped ───────────────────────────────────────────
select hasnt_table('public', 'captain_invites', 'no captain_invites');
select hasnt_table('public', 'captain_invite_events', 'no captain_invite_events');
select hasnt_table('public', 'captain_applications', 'no captain_applications');
select hasnt_table('public', 'application_documents', 'no application_documents');
select hasnt_table('app', 'join_tickets', 'no app.join_tickets');
select hasnt_table('app', 'join_code_tries', 'no app.join_code_tries');
select hasnt_table('app', 'proof_upload_reservations', 'no app.proof_upload_reservations (P.3 recreates it)');
select hasnt_enum('public', 'captain_application_status', 'no captain_application_status');
select hasnt_enum('public', 'captain_invite_status', 'no captain_invite_status');
select hasnt_enum('public', 'captain_invite_action', 'no captain_invite_action');
select hasnt_enum('public', 'proof_document_kind', 'no proof_document_kind');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and policyname like 'proof-of-office%'), 0,
  'no proof-of-office storage policy');
select is((select count(*)::int from storage.buckets where id = 'proof-of-office'), 0, 'no proof-of-office bucket');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'app') and (p.proname ~ 'captain|proof|join_code|barangay_status|forget_deleted')),
  0, 'no captain, proof, join-code or barangay-status function');
select is(
  (select count(*)::int from information_schema.sequences s
   where s.sequence_schema = 'public' and s.sequence_name in ('audit_log_id_seq', 'events_id_seq')
     and (has_sequence_privilege('service_role', s.sequence_schema || '.' || s.sequence_name, 'usage,select,update')
       or has_sequence_privilege('authenticated', s.sequence_schema || '.' || s.sequence_name, 'usage,select,update')
       or has_sequence_privilege('anon', s.sequence_schema || '.' || s.sequence_name, 'usage,select,update'))),
  0, 'no Data API role may use or set the log''s or the events'' id sequence');

select pg_temp.as_owner();
select * from finish();
rollback;
