-- Slice 2.2.0 (story 2.2, #45): check_captain_invite_code and its rate limits.
-- Run with `npx supabase test db`. One transaction, rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(45);

-- ── Fixtures (as the owner, which bypasses RLS) ───────────────────────────────
insert into public.users (id, display_name, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Admin', 'active'),
  ('00000000-0000-0000-0000-0000000000b1', 'Test Resident', 'active');
insert into public.user_identities (provider, external_id, user_id) values
  ('clerk', 'user_admin', '00000000-0000-0000-0000-0000000000a1'),
  ('clerk', 'user_resident', '00000000-0000-0000-0000-0000000000b1');
insert into public.user_roles (user_id, role, barangay_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', null),
  ('00000000-0000-0000-0000-0000000000b1', 'resident', null);

-- One invite per state, each on its own barangay, with a code we know.
create temp table codes (k text primary key, code text, status public.captain_invite_status, expires_at timestamptz);
insert into codes values
  ('open',     'AAAAAAAAA2', 'sent',     now() + interval '7 days'),
  ('not_sent', 'FFFFFFFFF7', 'not_sent', now() + interval '7 days'),
  ('used',     'BBBBBBBBB3', 'used',     now() + interval '7 days'),
  ('revoked',  'CCCCCCCCC4', 'revoked',  now() + interval '7 days'),
  ('expired',  'DDDDDDDDD5', 'expired',  now() - interval '1 day'),
  ('past',     'EEEEEEEEE6', 'sent',     now() - interval '1 minute');
insert into public.captain_invites (barangay_id, full_name, email, language, code_hash, status, expires_at, created_by, send_id)
select b.id, 'Juana Test ' || c.k, c.k || '@example.com', 'en',
       encode(extensions.digest(c.code, 'sha256'), 'hex'), c.status, c.expires_at,
       '00000000-0000-0000-0000-0000000000a1', gen_random_uuid()
from (select k, code, status, expires_at, row_number() over (order by k) as n from codes) c
join (select id, row_number() over (order by psgc_code) as n from public.barangays where psgc_code like '1606724%') b
  on b.n = c.n;
grant select on codes to anon, authenticated;

create temp table expect as
  select b.name as barangay, ci.name as city
  from public.captain_invites i
  join public.barangays b on b.id = i.barangay_id
  join public.cities ci on ci.id = b.city_id
  where i.full_name = 'Juana Test open';
grant select on expect to anon, authenticated;

-- A distinct keyed-IP hash per n, so each group of checks has its own budget.
create function pg_temp.ip(n integer) returns text language sql immutable as $$
  select lpad(to_hex(n), 64, '0');
$$;
create function pg_temp.outcome(p_code text, n integer) returns text language sql as $$
  select outcome from public.check_captain_invite_code(p_code, pg_temp.ip(n));
$$;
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
grant execute on function pg_temp.ip(integer), pg_temp.outcome(text, integer),
  pg_temp.as_user(jsonb), pg_temp.as_anon(), pg_temp.as_owner() to anon, authenticated;

-- ── Structure ─────────────────────────────────────────────────────────────────
select has_table('app', 'join_code_tries', 'app.join_code_tries exists');
select ok((select relrowsecurity from pg_class where oid = 'app.join_code_tries'::regclass), 'RLS is on');
select ok(
  (select bool_and(not has_table_privilege(r, 'app.join_code_tries', p))
   from unnest(array['anon', 'authenticated', 'service_role']) r,
        unnest(array['select', 'insert', 'update', 'delete']) p),
  'nobody reads or writes the tries table directly');
select ok(
  (select p.prosecdef and p.proconfig = array['search_path=""']
   from pg_proc p where p.oid = 'public.check_captain_invite_code(text, text)'::regprocedure),
  'the check is security definer with an empty search_path');
select ok(has_function_privilege('anon', 'public.check_captain_invite_code(text, text)', 'execute')
      and has_function_privilege('authenticated', 'public.check_captain_invite_code(text, text)', 'execute'),
  'visitors and signed-in users may run the check');
select is(
  (select array_to_string(p.proargnames, ',') from pg_proc p where p.oid = 'public.check_captain_invite_code(text, text)'::regprocedure),
  'p_code,p_ip_hash,outcome,full_name,barangay_name,city_name,expires_at',
  'the check returns no hash, email or id');
select throws_ok($$insert into app.join_code_tries (bucket, hour, tries) values ('203.0.113.9', now(), 1)$$,
  '23514', null, 'a plain IP address cannot be stored');

-- ── Outcomes, as a visitor ───────────────────────────────────────────────────
select pg_temp.as_anon();
create temp table got as select * from public.check_captain_invite_code('AAAAAAAAA2', pg_temp.ip(1));
select is((select outcome from got), 'valid', 'an open invite''s whole code is valid');
select is((select full_name from got), 'Juana Test open', 'a valid code shows the invited name');
select is((select barangay_name from got), (select barangay from expect), 'a valid code shows the barangay');
select is((select city_name from got), (select city from expect), 'a valid code shows the city');
select ok((select expires_at > now() from got), 'a valid code shows when it expires');
select is(pg_temp.outcome(' aaaa-aaaa a2 ', 1), 'valid', 'spaces, hyphens and lower case are ignored');
select is(pg_temp.outcome('FFFFFFFFF7', 1), 'valid', 'a Not sent invite''s code is valid (the email may have gone out)');
select is(pg_temp.outcome('AAAAAAAAA', 2), 'wrong', 'nine of ten characters is wrong');
select is(pg_temp.outcome('AAAAAAAAA3', 2), 'wrong', 'one character off is wrong');
select is(pg_temp.outcome('AAAAAAAAA22', 2), 'wrong', 'an extra character is wrong');
select is(pg_temp.outcome('', 2), 'wrong', 'an empty code is wrong');
select is(pg_temp.outcome(null, 2), 'wrong', 'a missing code is wrong');
select is(pg_temp.outcome(repeat('A', 5000), 3), 'wrong', 'a very long input is wrong');
select is(pg_temp.outcome('BBBBBBBBB3', 3), 'used', 'a used invite says used');
select is(pg_temp.outcome('CCCCCCCCC4', 3), 'revoked', 'a revoked invite says revoked');
select is(pg_temp.outcome('DDDDDDDDD5', 3), 'expired', 'an invite marked expired says expired');
select is(pg_temp.outcome('EEEEEEEEE6', 3), 'expired', 'an open invite past its date says expired');
select is((select count(*)::int from public.check_captain_invite_code('BBBBBBBBB3', pg_temp.ip(4)) where full_name is not null or barangay_name is not null or expires_at is not null),
  0, 'used, expired and revoked show no invite data');
select throws_ok($$select * from public.check_captain_invite_code('AAAAAAAAA2', 'not-a-hash')$$,
  '22023', null, 'a malformed ip hash is refused');
select throws_ok($$select * from public.check_captain_invite_code('AAAAAAAAA2', null)$$,
  '22023', null, 'a missing ip hash is refused');
select throws_ok($$select * from app.join_code_tries$$, '42501', null, 'a visitor cannot read the tries');
select throws_ok($$select code_hash from public.captain_invites$$, '42501', null, 'a visitor cannot read code hashes');

-- ── Signed in ─────────────────────────────────────────────────────────────────
select pg_temp.as_user('{"sub":"user_resident","role":"authenticated","fva":[3,3]}');
select is(pg_temp.outcome('AAAAAAAAA2', 5), 'valid', 'a signed-in resident gets the same answer');
select throws_ok($$select * from app.join_code_tries$$, '42501', null, 'a signed-in user cannot read the tries');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[3,3],"sts":"active"}');
select throws_ok($$select * from app.join_code_tries$$, '42501', null, 'an admin cannot read the tries either');

-- ── 10 tries per IP per hour ─────────────────────────────────────────────────
select pg_temp.as_anon();
select pg_temp.outcome('ZZZZZZZZZZ', 6) from generate_series(1, 9);
select is(pg_temp.outcome('AAAAAAAAA2', 6), 'valid', 'the 10th try in an hour still checks the code');
select is(pg_temp.outcome('AAAAAAAAA2', 6), 'rate_limited', 'the 11th try is refused, even with a valid code');
select is((select count(*)::int from public.check_captain_invite_code('AAAAAAAAA2', pg_temp.ip(6)) where full_name is not null),
  0, 'a refused try shows no invite data');
select is(pg_temp.outcome('AAAAAAAAA2', 7), 'valid', 'another IP still has its own 10');

select pg_temp.as_owner();
select is((select tries from app.join_code_tries where bucket = pg_temp.ip(6)), 12, 'refused tries are still counted for that IP');
create temp table global_before as select tries from app.join_code_tries where bucket = 'global';
select pg_temp.as_anon();
select pg_temp.outcome('AAAAAAAAA2', 6);
select pg_temp.as_owner();
select is((select tries from app.join_code_tries where bucket = 'global'), (select tries from global_before),
  'a try refused per IP does not use up the global cap');

-- ── 1,000 tries per hour in all ──────────────────────────────────────────────
update app.join_code_tries set tries = 998 where bucket = 'global';
select pg_temp.as_anon();
select is(pg_temp.outcome('AAAAAAAAA2', 8), 'valid', 'the 999th try in all is checked');
select is(pg_temp.outcome('AAAAAAAAA2', 9), 'valid', 'the 1,000th try in all is checked');
select is(pg_temp.outcome('AAAAAAAAA2', 10), 'busy', 'the 1,001st try in all is refused, from any IP');
select is((select count(*)::int from public.check_captain_invite_code('AAAAAAAAA2', pg_temp.ip(13)) where full_name is not null),
  0, 'a try refused by the global cap shows no invite data');
select pg_temp.as_owner();
select is((select count(*)::int from app.join_code_tries where bucket in (pg_temp.ip(10), pg_temp.ip(13))), 0,
  'a try refused by the global cap writes no row (made-up hashes can''t grow the table)');
select is((select tries from app.join_code_tries where bucket = 'global'), 1000, 'and doesn''t add to the global count');

-- ── Old hours are deleted ────────────────────────────────────────────────────
select pg_temp.as_owner();
insert into app.join_code_tries (bucket, hour, tries) values
  (pg_temp.ip(11), date_trunc('hour', now()) - interval '1 hour', 3),
  ('global', date_trunc('hour', now()) - interval '2 hours', 50);
select pg_temp.as_anon();
select pg_temp.outcome('AAAAAAAAA2', 12);
select pg_temp.as_owner();
select is((select count(*)::int from app.join_code_tries where hour < date_trunc('hour', now())), 0,
  'rows of past hours are deleted by the next check');

select * from finish();
rollback;
