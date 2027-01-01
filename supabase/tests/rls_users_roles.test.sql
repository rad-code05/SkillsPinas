-- Story 1.1 (#10): row-level security on users, user_identities, user_roles.
-- Slice P.1.1 (#76): roles user, worker, helpdesk, admin; the captain tables gone.
-- Run with `npx supabase test db`. Everything happens in one transaction that
-- is rolled back, so no test data is left behind.
begin;
create extension if not exists pgtap with schema extensions;
select plan(49);

-- ── Fixtures (as the owner, which bypasses RLS) ───────────────────────────────
insert into public.users (id, display_name, status) values
  ('00000000-0000-0000-0000-00000000000a', 'Test Admin', 'active'),
  ('00000000-0000-0000-0000-00000000000b', 'Test User B', 'active'),
  ('00000000-0000-0000-0000-00000000000c', 'Test User C', 'disabled');
insert into public.user_identities (provider, external_id, user_id) values
  ('clerk', 'user_admin', '00000000-0000-0000-0000-00000000000a'),
  ('clerk', 'user_b', '00000000-0000-0000-0000-00000000000b'),
  ('clerk', 'user_c', '00000000-0000-0000-0000-00000000000c');
insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-00000000000a', 'admin'),
  ('00000000-0000-0000-0000-00000000000b', 'user'),
  ('00000000-0000-0000-0000-00000000000c', 'admin');

-- Act as a signed-in Clerk session with the given claims.
create function pg_temp.as_user(claims jsonb) returns void language sql as $$
  select set_config('request.jwt.claims', claims::text, true);
  select set_config('role', 'authenticated', true);
$$;
create function pg_temp.as_owner() returns void language sql as $$
  select set_config('role', 'postgres', true);
  select set_config('request.jwt.claims', '', true);
$$;
-- The migration removes the default EXECUTE grant on new functions; these test
-- helpers need it back so the client roles can switch identity between checks.
grant execute on function pg_temp.as_user(jsonb), pg_temp.as_owner() to anon, authenticated;

-- ── Structure ─────────────────────────────────────────────────────────────────
select is(
  (select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity),
  0, 'every table in public has row-level security on');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proconfig is distinct from array['search_path=""']),
  0, 'every app function has an empty search_path');
-- The only app function that runs as its caller: the audit log's refusal trigger
-- (it only raises). Everything else is security definer (P.1.1).
select results_eq(
  $$select p.proname::text collate "C" from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and not p.prosecdef$$,
  $$values ('refuse_audit_log_change'::text collate "C")$$,
  'every app helper but the audit log''s refusal trigger is security definer');
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and cmd <> 'SELECT'),
  0, 'no insert, update or delete policies for clients');
select ok(not has_schema_privilege('anon', 'app', 'usage'), 'anon cannot reach the app schema');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and has_function_privilege('anon', p.oid, 'execute')),
  0, 'anon cannot run any app helper');
-- Exact table grants: a later accidental GRANT shows up here, not only in the policies.
select results_eq(
  $$select grantee::text collate "C", table_name::text collate "C",
           string_agg(privilege_type::text, ',' order by privilege_type) collate "C"
    from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('anon', 'authenticated')
    group by grantee, table_name order by grantee, table_name$$,
  $$values ('anon' collate "C", 'barangays' collate "C", 'SELECT' collate "C"),
           ('anon', 'cities', 'SELECT'), ('anon', 'provinces', 'SELECT'), ('anon', 'regions', 'SELECT'),
           ('authenticated', 'barangays', 'SELECT'),
           ('authenticated', 'cities', 'SELECT'), ('authenticated', 'events', 'SELECT'),
           ('authenticated', 'provinces', 'SELECT'), ('authenticated', 'regions', 'SELECT'),
           ('authenticated', 'user_identities', 'SELECT'),
           ('authenticated', 'user_roles', 'SELECT'),
           ('authenticated', 'users', 'SELECT')$$,
  'every client grant in public, listed on purpose: a new table must add its row here');

-- ── Anonymous visitors ────────────────────────────────────────────────────────
set local role anon;
select throws_ok('select * from public.users', '42501', null, 'anon cannot read users');
select throws_ok('select * from public.user_identities', '42501', null, 'anon cannot read user_identities');
select throws_ok('select * from public.user_roles', '42501', null, 'anon cannot read user_roles');
select pg_temp.as_owner();

-- ── An ordinary user reads only their own rows ────────────────────────────────
select pg_temp.as_user('{"sub":"user_b","role":"authenticated","fva":[1,1]}');
select results_eq('select id from public.users',
  $$values ('00000000-0000-0000-0000-00000000000b'::uuid)$$, 'user B sees only their own user row');
select results_eq('select external_id from public.user_identities',
  $$values ('user_b'::text)$$, 'user B sees only their own identity');
select results_eq('select role::text from public.user_roles',
  $$values ('user'::text)$$, 'user B sees only their own role');
select is(app.is_admin(), false, 'user B is not an admin');
select is(app.has_role('user'), true, 'has_role sees user B''s own role');

-- ── An admin with a verified second factor reads everything ───────────────────
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,3]}');
select is(app.is_admin(), true, 'admin with verified 2-step is admin');
-- Only this test's fixtures are counted: an e2e run may write other rows meanwhile.
select is((select count(*)::int from public.users where id::text like '00000000-0000-0000-0000-00000000000_'), 3, 'admin sees all users');
select is((select count(*)::int from public.user_identities where external_id in ('user_admin', 'user_b', 'user_c')), 3, 'admin sees all identities');
select is((select count(*)::int from public.user_roles where user_id::text like '00000000-0000-0000-0000-00000000000_'), 3, 'admin sees all roles');

-- ── Half-signed-in admins get only their own rows, in every table ─────────────
create function pg_temp.sees_only_own_admin_rows(label text) returns setof text language sql as $$
  select results_eq('select id from public.users',
    $v$values ('00000000-0000-0000-0000-00000000000a'::uuid)$v$, label || ': own user row only')
  union all
  select results_eq('select external_id from public.user_identities',
    $v$values ('user_admin'::text)$v$, label || ': own identity only')
  union all
  select results_eq('select role::text from public.user_roles',
    $v$values ('admin'::text)$v$, label || ': own role only');
$$;
grant execute on function pg_temp.sees_only_own_admin_rows(text) to authenticated;

select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,-1]}');
select is(app.is_admin(), false, 'admin without a verified second factor is not admin');
select * from pg_temp.sees_only_own_admin_rows('no second factor');

select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,3],"sts":"pending"}');
select is(app.is_admin(), false, 'admin with a pending session is not admin');
select * from pg_temp.sees_only_own_admin_rows('pending session');

select pg_temp.as_user('{"sub":"user_admin","role":"authenticated"}');
select is(app.is_admin(), false, 'admin token with no fva claim is not admin');
select * from pg_temp.sees_only_own_admin_rows('no fva claim');

select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":"3,3"}');
select is(app.is_admin(), false, 'malformed fva claim counts as not verified');
select * from pg_temp.sees_only_own_admin_rows('malformed fva');

select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,"3"]}');
select is(app.is_admin(), false, 'a non-numeric second-factor age counts as not verified');
select * from pg_temp.sees_only_own_admin_rows('non-numeric fva');

-- ── Unknown and disabled users read nothing ───────────────────────────────────
select pg_temp.as_user('{"sub":"user_nobody","role":"authenticated","fva":[1,1]}');
select is((select count(*)::int from public.users), 0, 'an unknown Clerk user sees no users');
select is(app.current_user_id(), null, 'an unknown Clerk user has no user id');

select pg_temp.as_user('{"role":"authenticated","fva":[1,1]}');
select is((select count(*)::int from public.user_roles), 0, 'a token without a user id (sub) sees nothing');

select pg_temp.as_user('{"sub":"user_c","role":"authenticated","fva":[1,1]}');
select is(app.is_admin(), false, 'a disabled user with the admin role is not admin');
select is((select count(*)::int from public.users), 0, 'a disabled user sees nothing');

-- ── No client writes, not even to their own rows ──────────────────────────────
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,3]}');
select throws_ok(
  $$insert into public.users (display_name) values ('Sneaky')$$,
  '42501', null, 'a full admin cannot insert users from the client');
select throws_ok(
  $$update public.users set display_name = 'Renamed' where id = '00000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'a full admin cannot update even their own row from the client');
select throws_ok(
  $$insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-00000000000b', 'admin')$$,
  '42501', null, 'nobody can grant a role from the client');
select throws_ok(
  $$delete from public.user_identities$$,
  '42501', null, 'nobody can delete identities from the client');

-- A user cannot gain admin rights by sending a role in the token.
select pg_temp.as_user('{"sub":"user_b","role":"authenticated","fva":[1,1],"app_role":"admin","is_admin":true}');
select is(app.is_admin(), false, 'claims sent by the client do not grant admin');

select pg_temp.as_owner();
select * from finish();
rollback;
