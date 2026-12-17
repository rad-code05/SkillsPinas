-- Slice 2.1.0 (story 2.1, #44): captain_invites, admin_create_captain_invite,
-- admin_mark_captain_invite_sent. Run with `npx supabase test db`. One transaction,
-- rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

-- ── Fixtures (as the owner, which bypasses RLS) ───────────────────────────────
insert into public.users (id, display_name, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Admin', 'active'),
  ('00000000-0000-0000-0000-0000000000b1', 'Test Resident', 'active'),
  ('00000000-0000-0000-0000-0000000000c1', 'Test Captain', 'active');
insert into public.user_identities (provider, external_id, user_id) values
  ('clerk', 'user_admin', '00000000-0000-0000-0000-0000000000a1'),
  ('clerk', 'user_resident', '00000000-0000-0000-0000-0000000000b1'),
  ('clerk', 'user_captain', '00000000-0000-0000-0000-0000000000c1');

create temp table t (k text primary key, id uuid);
insert into t select 'free1', id from public.barangays where psgc_code like '1606724%' order by psgc_code limit 1;
insert into t select 'free2', id from public.barangays where psgc_code like '1606724%' order by psgc_code offset 1 limit 1;
insert into t select 'taken', id from public.barangays where psgc_code like '1606724%' order by psgc_code offset 2 limit 1;
grant select on t to authenticated, anon;

insert into public.user_roles (user_id, role, barangay_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', null),
  ('00000000-0000-0000-0000-0000000000b1', 'resident', null),
  ('00000000-0000-0000-0000-0000000000c1', 'captain', (select id from t where k = 'taken'));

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
select has_table('public', 'captain_invites', 'captain_invites exists');
select ok((select relrowsecurity from pg_class where oid = 'public.captain_invites'::regclass), 'RLS is on');
select ok(not has_column_privilege('authenticated', 'public.captain_invites', 'code_hash', 'select'),
  'signed-in users cannot select code_hash');
select ok(not has_table_privilege('authenticated', 'public.captain_invites', 'insert')
      and not has_table_privilege('authenticated', 'public.captain_invites', 'update')
      and not has_table_privilege('authenticated', 'public.captain_invites', 'delete'),
  'signed-in users cannot write the table directly');
select ok(not has_table_privilege('anon', 'public.captain_invites', 'select'), 'anon cannot read the table');
select ok(
  (select p.prosecdef and p.proconfig = array['search_path=""']
   from pg_proc p where p.oid = 'public.admin_create_captain_invite(uuid, text, text, text)'::regprocedure),
  'create is security definer with an empty search_path');
select ok(
  (select p.prosecdef and p.proconfig = array['search_path=""']
   from pg_proc p where p.oid = 'public.admin_mark_captain_invite_sent(uuid)'::regprocedure),
  'mark-sent is security definer with an empty search_path');
select ok(not has_function_privilege('anon', 'public.admin_create_captain_invite(uuid, text, text, text)', 'execute'),
  'anon cannot run create');
select ok(not has_function_privilege('anon', 'public.admin_mark_captain_invite_sent(uuid)', 'execute'),
  'anon cannot run mark-sent');

-- ── Who may not create ───────────────────────────────────────────────────────
select pg_temp.as_user('{"sub":"user_resident","role":"authenticated","fva":[3,3]}');
select throws_ok($$select * from public.admin_create_captain_invite((select id from t where k='free1'), 'Juan Cruz', 'juan@example.com', 'en')$$,
  '42501', null, 'a resident cannot create an invite');
select pg_temp.as_user('{"sub":"user_captain","role":"authenticated","fva":[3,3]}');
select throws_ok($$select * from public.admin_create_captain_invite((select id from t where k='free1'), 'Juan Cruz', 'juan@example.com', 'en')$$,
  '42501', null, 'a captain cannot create an invite');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,3],"sts":"pending"}');
select throws_ok($$select * from public.admin_create_captain_invite((select id from t where k='free1'), 'Juan Cruz', 'juan@example.com', 'en')$$,
  '42501', null, 'an admin with a pending session cannot create an invite');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,-1]}');
select throws_ok($$select * from public.admin_create_captain_invite((select id from t where k='free1'), 'Juan Cruz', 'juan@example.com', 'en')$$,
  '42501', null, 'an admin without a verified second factor cannot create an invite');
select pg_temp.as_anon();
select throws_ok($$select * from public.admin_create_captain_invite((select id from t where k='free1'), 'Juan Cruz', 'juan@example.com', 'en')$$,
  '42501', null, 'anon cannot create an invite');

-- ── An admin creates one ─────────────────────────────────────────────────────
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,3],"sts":"active"}');
create temp table made as select * from public.admin_create_captain_invite((select id from t where k = 'free1'), '  Juan Dela Cruz ', ' Juan@Example.com ', 'tl');
select is((select count(*)::int from made), 1, 'an admin creates an invite');
select ok((select code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$' from made), 'the code is 10 characters without look-alikes');
select ok((select expires_at between now() + interval '7 days' - interval '1 minute' and now() + interval '7 days' from made),
  'it expires in 7 days');

select pg_temp.as_owner();
select is((select code_hash from public.captain_invites where id = (select invite_id from made)),
  (select encode(extensions.digest(code, 'sha256'), 'hex') from made), 'only the SHA-256 of the code is stored');
select is((select status::text from public.captain_invites where id = (select invite_id from made)), 'not_sent', 'it starts as not_sent');
select is((select full_name || '|' || email from public.captain_invites where id = (select invite_id from made)),
  'Juan Dela Cruz|juan@example.com', 'name is trimmed and email trimmed and lower-cased');
select is((select created_by from public.captain_invites where id = (select invite_id from made)),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'it records which admin made it');

-- ── Reading ──────────────────────────────────────────────────────────────────
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,3],"sts":"active"}');
select is((select count(*)::int from public.captain_invites), 1, 'the admin reads invites');
select throws_ok($$select code_hash from public.captain_invites$$, '42501', null, 'the admin cannot read code_hash');
select pg_temp.as_user('{"sub":"user_resident","role":"authenticated","fva":[3,3]}');
select is((select count(*)::int from public.captain_invites), 0, 'a resident reads no invites');
select pg_temp.as_user('{"sub":"user_captain","role":"authenticated","fva":[3,3]}');
select is((select count(*)::int from public.captain_invites), 0, 'a captain reads no invites');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,3],"sts":"pending"}');
select is((select count(*)::int from public.captain_invites), 0, 'an admin with a pending session reads no invites');

-- ── The barangay rules ───────────────────────────────────────────────────────
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,3],"sts":"active"}');
select throws_ok($$select * from public.admin_create_captain_invite((select id from t where k='free1'), 'Other Person', 'other@example.com', 'en')$$,
  'P0001', 'barangay has an open invite', 'a second open invite for the same barangay is refused');
select throws_ok($$select * from public.admin_create_captain_invite((select id from t where k='taken'), 'Other Person', 'other@example.com', 'en')$$,
  'P0001', 'barangay already has a captain', 'a barangay with a captain cannot be invited');
select throws_ok($$select * from public.admin_create_captain_invite(gen_random_uuid(), 'Other Person', 'other@example.com', 'en')$$,
  '22023', null, 'an unknown barangay is refused');
select throws_ok($$select * from public.admin_create_captain_invite((select id from t where k='free2'), 'Other Person', 'not-an-email', 'en')$$,
  '23514', null, 'a malformed email is refused');
select throws_ok($$select * from public.admin_create_captain_invite((select id from t where k='free2'), 'Other Person', 'other@example.com', 'fr')$$,
  '23514', null, 'an unknown language is refused');

-- An expired open invite no longer blocks a new one.
select pg_temp.as_owner();
update public.captain_invites set expires_at = now() - interval '1 second' where id = (select invite_id from made);
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,3],"sts":"active"}');
select lives_ok($$select * from public.admin_create_captain_invite((select id from t where k='free1'), 'New Person', 'new@example.com', 'ceb')$$,
  'after the old invite expired, a new one can be made');
select pg_temp.as_owner();
select is((select status::text from public.captain_invites where id = (select invite_id from made)), 'expired',
  'the old invite is now marked expired');

-- ── Mark sent ────────────────────────────────────────────────────────────────
select pg_temp.as_user('{"sub":"user_resident","role":"authenticated","fva":[3,3]}');
select throws_ok(format('select public.admin_mark_captain_invite_sent(%L)', (select id from public.captain_invites where email = 'new@example.com')),
  '42501', null, 'a resident cannot mark an invite sent');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,3],"sts":"active"}');
select lives_ok(format('select public.admin_mark_captain_invite_sent(%L)', (select id from public.captain_invites where email = 'new@example.com')),
  'the admin marks it sent');
select throws_ok(format('select public.admin_mark_captain_invite_sent(%L)', (select id from public.captain_invites where email = 'new@example.com')),
  '22023', null, 'an invite that is already sent cannot be marked again');

select * from finish();
rollback;
