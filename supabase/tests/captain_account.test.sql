-- Slice 2.2.1 (story 2.2, #45): begin_captain_join, claim_captain_invite and
-- captain_applications' row-level security.
-- Run with `npx supabase test db`. One transaction, rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(64);

-- ── Fixtures (as the owner, which bypasses RLS) ───────────────────────────────
insert into public.users (id, display_name, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Admin', 'active'),
  ('00000000-0000-0000-0000-0000000000b1', 'Test Resident', 'active'),
  ('00000000-0000-0000-0000-0000000000c1', 'Test Captain Elsewhere', 'active');
insert into public.user_identities (provider, external_id, user_id) values
  ('clerk', 'user_admin', '00000000-0000-0000-0000-0000000000a1'),
  ('clerk', 'user_resident', '00000000-0000-0000-0000-0000000000b1'),
  ('clerk', 'user_captain', '00000000-0000-0000-0000-0000000000c1');

-- Barangays by number, so each invite (and the other captain) has its own.
create temp table brgy as
  select id, row_number() over (order by psgc_code) as n from public.barangays;
insert into public.user_roles (user_id, role, barangay_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', null),
  ('00000000-0000-0000-0000-0000000000b1', 'resident', null),
  ('00000000-0000-0000-0000-0000000000c1', 'captain', (select id from brgy where n = 20));

-- One invite per state, each on its own barangay, with a code we know.
create temp table codes (k text primary key, n integer, code text, status public.captain_invite_status,
                         expires_at timestamptz, email text, full_name text);
insert into codes values
  ('open',    1, 'AAAAAAAAA2', 'sent',     now() + interval '7 days', 'open@example.com',  'Juana Open-Test'),
  ('open2',   2, 'GGGGGGGGG8', 'sent',     now() + interval '7 days', 'open2@example.com', 'Juana Second-Test'),
  ('upper',   3, 'FFFFFFFFF7', 'not_sent', now() + interval '7 days', 'Mixed.Case@Example.COM', repeat('Long Name ', 10)),
  ('used',    4, 'BBBBBBBBB3', 'used',     now() + interval '7 days', 'used@example.com',  'Juana Used-Test'),
  ('revoked', 5, 'CCCCCCCCC4', 'revoked',  now() + interval '7 days', 'revoked@example.com', 'Juana Revoked-Test'),
  ('expired', 6, 'DDDDDDDDD5', 'expired',  now() - interval '1 day',  'expired@example.com', 'Juana Expired-Test'),
  ('past',    7, 'EEEEEEEEE6', 'sent',     now() - interval '1 minute', 'past@example.com', 'Juana Past-Test');
insert into public.captain_invites (barangay_id, full_name, email, language, code_hash, status, expires_at, created_by, send_id)
select b.id, c.full_name, c.email, 'en', encode(extensions.digest(c.code, 'sha256'), 'hex'), c.status, c.expires_at,
       '00000000-0000-0000-0000-0000000000a1', gen_random_uuid()
from codes c join brgy b on b.n = c.n;
grant select on codes, brgy to anon, authenticated;

-- A distinct keyed-IP hash per n, so each group of checks has its own budget.
create function pg_temp.ip(n integer) returns text language sql immutable as $$
  select lpad(to_hex(n), 64, '0');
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
-- A brand-new Clerk account right after the sign-up: 2-step not set up yet. Its
-- email is the token's email claim (slice 2.2.5); null leaves the claim out.
create function pg_temp.as_new_account(sub text, email text default null) returns void language sql as $$
  select pg_temp.as_user(jsonb_strip_nulls(jsonb_build_object('sub', sub, 'role', 'authenticated', 'fva', jsonb_build_array(0, -1),
                                                              'sts', 'pending', 'email', email)));
$$;
grant execute on function pg_temp.ip(integer), pg_temp.as_user(jsonb), pg_temp.as_anon(),
  pg_temp.as_owner(), pg_temp.as_new_account(text, text) to anon, authenticated;

-- The hint of the claim's error (throws_ok can't read hints).
create function pg_temp.claim_hint(code text) returns text language plpgsql as $f$
declare h text;
begin
  perform public.claim_captain_invite(code);
  return null;
exception when raise_exception then
  get stacked diagnostics h = pg_exception_hint;
  return h;
end
$f$;
grant execute on function pg_temp.claim_hint(text) to authenticated;

-- ── Structure ─────────────────────────────────────────────────────────────────
select ok((select relrowsecurity from pg_class where oid = 'public.captain_applications'::regclass), 'RLS is on');
select ok(
  (select bool_and(not has_table_privilege(r, 'public.captain_applications', p))
   from unnest(array['anon', 'authenticated', 'service_role']) r,
        unnest(array['insert', 'update', 'delete']) p)
  and not has_table_privilege('anon', 'public.captain_applications', 'select'),
  'nobody writes applications directly; anon cannot read them');
select ok(
  (select bool_and(p.prosecdef and p.proconfig = array['search_path=""'])
   from pg_proc p where p.oid in ('public.begin_captain_join(text, text)'::regprocedure,
                                  'public.claim_captain_invite(text)'::regprocedure,
                                  'app.spend_join_code_try(text)'::regprocedure)),
  'begin, claim and the tries helper are security definer with an empty search_path');
select ok(
  has_function_privilege('anon', 'public.begin_captain_join(text, text)', 'execute')
  and not has_function_privilege('anon', 'public.claim_captain_invite(text)', 'execute')
  and has_function_privilege('authenticated', 'public.claim_captain_invite(text)', 'execute'),
  'anyone may begin; only a signed-in account may claim');
select hasnt_function('public', 'claim_captain_invite', array['text', 'text'],
  'the claim no longer takes an email from the caller (slice 2.2.5)');
select ok(
  (select bool_and(not has_function_privilege(r, f, 'execute'))
   from unnest(array['anon', 'authenticated', 'service_role']) r,
        unnest(array['app.spend_join_code_try(text)', 'app.clean_invite_code(text)']) f),
  'the internal helpers are callable by nobody but their owner');

-- ── begin_captain_join (as anon) ──────────────────────────────────────────────
select pg_temp.as_anon();
select results_eq($$select outcome, email from public.begin_captain_join('aaaa-aaaaa 2', pg_temp.ip(1))$$,
  $$values ('valid'::text, 'open@example.com'::text)$$, 'an open invite gives its email (code tidied as in the app)');
select results_eq($$select outcome, email from public.begin_captain_join('AAAAAAAAA3', pg_temp.ip(1))$$,
  $$values ('wrong'::text, null::text)$$, 'a wrong code: wrong, no email');
select results_eq($$select outcome, email from public.begin_captain_join('AAAAAAAAA', pg_temp.ip(1))$$,
  $$values ('wrong'::text, null::text)$$, 'part of a code: wrong, no email');
select results_eq(
  $$select c.k, b.outcome, b.email from codes c, public.begin_captain_join(c.code, pg_temp.ip(2)) b
    where c.k in ('used', 'revoked', 'expired', 'past') order by c.k$$,
  $$values ('expired'::text, 'expired'::text, null::text), ('past', 'expired', null),
           ('revoked', 'revoked', null), ('used', 'used', null)$$,
  'used, revoked, expired (by status or date): their outcome, no email');
-- The cap counts valid answers only: the tries are spent first (review of 2.2.5).
select pg_temp.as_owner();
select is((select count(*)::int from app.join_tickets t join public.captain_invites i on i.id = t.invite_id
           where i.email in ('used@example.com', 'revoked@example.com', 'expired@example.com', 'past@example.com')), 0,
  'begins answering used, revoked or expired spend no ticket');
select pg_temp.as_anon();
select throws_ok($$select * from public.begin_captain_join('AAAAAAAAA2', 'not-a-hash')$$, '22023', null,
  'a malformed ip hash is refused');

-- Shared budget with the code check: 5 checks + 5 begins pass, the 11th try is refused.
select is(
  (select count(*)::int from generate_series(1, 5) i cross join lateral public.check_captain_invite_code('AAAAAAAAA2', pg_temp.ip(3 + 0 * i)) c
   where c.outcome = 'valid'), 5, 'five code checks from one IP');
select is(
  (select count(*)::int from generate_series(1, 5) i cross join lateral public.begin_captain_join('GGGGGGGGG8', pg_temp.ip(3 + 0 * i)) b
   where b.outcome = 'valid'), 5, 'five more tries through begin: the tenth is still allowed');
select results_eq($$select outcome, email from public.begin_captain_join('AAAAAAAAA2', pg_temp.ip(3))$$,
  $$values ('rate_limited'::text, null::text)$$, 'the eleventh try in the hour is refused, without the email');
select pg_temp.as_owner();
select is((select t.tickets from app.join_tickets t join public.captain_invites i on i.id = t.invite_id
           where i.email = 'open@example.com' and t.hour = date_trunc('hour', now())), 1,
  'a begin refused by the per-IP limit spends no ticket (still the first begin''s one)');
select pg_temp.as_anon();

-- Sign-up tickets per invite (slice 2.2.5): AAAAAAAAA2 had one valid begin above.
select is(
  (select count(*)::int from generate_series(10, 13) i cross join lateral public.begin_captain_join('AAAAAAAAA2', pg_temp.ip(i)) b
   where b.outcome = 'valid'), 4, 'four more valid begins from other IPs: five tickets for the invite this hour');
select results_eq($$select outcome, email from public.begin_captain_join('AAAAAAAAA2', pg_temp.ip(14))$$,
  $$values ('rate_limited'::text, null::text)$$, 'the sixth ticket for one invite in the hour is refused, without the email, from any IP');
select results_eq($$select outcome from public.begin_captain_join('FFFFFFFFF7', pg_temp.ip(15))$$,
  $$values ('valid'::text)$$, 'another invite has its own five');
select pg_temp.as_owner();
select ok(
  (select relrowsecurity from pg_class where oid = 'app.join_tickets'::regclass)
  and (select bool_and(not has_table_privilege(r, 'app.join_tickets', p))
       from unnest(array['anon', 'authenticated', 'service_role']) r,
            unnest(array['select', 'insert', 'update', 'delete']) p),
  'join_tickets: RLS on, nobody but the owner reads or writes it');
-- open2 spent its five in the budget test above: only a past hour is left full.
delete from app.join_tickets t using public.captain_invites i where t.invite_id = i.id and i.email = 'open2@example.com';
insert into app.join_tickets (hour, invite_id, tickets)
  select date_trunc('hour', now()) - interval '2 hours', i.id, 9 from public.captain_invites i where i.email = 'open2@example.com';
select pg_temp.as_anon();
select results_eq($$select outcome from public.begin_captain_join('GGGGGGGGG8', pg_temp.ip(16))$$,
  $$values ('valid'::text)$$, 'tickets of past hours don''t count');
select pg_temp.as_owner();
select is((select count(*)::int from app.join_tickets where hour < date_trunc('hour', now())), 0,
  'the next begin deleted the past hours');
insert into app.join_tickets (hour, invite_id, tickets)
  select date_trunc('hour', now()) - interval '2 hours', i.id, 1 from public.captain_invites i where i.email = 'open2@example.com';
select * from public.cleanup_daily();
select is((select count(*)::int from app.join_tickets where hour < date_trunc('hour', now())), 0,
  'the daily cleanup deletes past hours'' tickets too');

-- ── claim_captain_invite ──────────────────────────────────────────────────────
select pg_temp.as_anon();
select throws_ok($$select public.claim_captain_invite('AAAAAAAAA2')$$, '42501', null,
  'anon cannot claim');
select pg_temp.as_user('{"role":"authenticated","email":"open@example.com"}');
select throws_ok($$select public.claim_captain_invite('AAAAAAAAA2')$$, '42501', null,
  'a token without an account (no sub) cannot claim');

-- Accounts that already belong to someone never claim, whatever the code.
select pg_temp.as_user('{"sub":"user_resident","role":"authenticated","fva":[1,1],"email":"open@example.com"}');
select is(public.claim_captain_invite('AAAAAAAAA2'), 'already_linked', 'a resident cannot claim');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[1,1],"email":"open@example.com"}');
select is(public.claim_captain_invite('AAAAAAAAA2'), 'already_linked', 'an admin cannot claim');

select pg_temp.as_new_account('user_new1', 'open@example.com');
select is(public.claim_captain_invite('AAAAAAAAA3'), 'wrong', 'a wrong code');
select is(public.claim_captain_invite('AAAAAAAAA'), 'wrong', 'part of a code');
select pg_temp.as_new_account('user_new1', 'someone.else@example.com');
select is(public.claim_captain_invite('AAAAAAAAA2'), 'email_mismatch',
  'an account whose token email is not the invite''s');
select pg_temp.as_new_account('user_new1');
select throws_ok($$select public.claim_captain_invite('AAAAAAAAA2')$$, 'P0001', 'the session token has no email claim',
  'a token without an email claim: an error (our setup), not a final refusal');
select is(pg_temp.claim_hint('AAAAAAAAA2'), 'email_claim_missing', 'that error carries the hint email_claim_missing');
select pg_temp.as_new_account('user_new1', '   ');
select throws_ok($$select public.claim_captain_invite('AAAAAAAAA2')$$, 'P0001', 'the session token has no email claim',
  'a blank email claim counts as none');
select pg_temp.as_new_account('user_new1', 'open@example.com');
select results_eq(
  $$select c.k, public.claim_captain_invite(c.code) from codes c
    where c.k in ('used', 'revoked', 'expired', 'past') order by c.k$$,
  $$values ('expired'::text, 'expired'::text), ('past', 'expired'), ('revoked', 'revoked'), ('used', 'used')$$,
  'used, revoked and expired invites cannot be claimed');
select pg_temp.as_owner();
select is((select count(*)::int from public.user_identities where external_id = 'user_new1'), 0,
  'refused claims wrote no account link');
select is((select count(*)::int from public.captain_applications), 0, 'refused claims wrote no application');
select is((select i.status::text from public.captain_invites i join codes c on c.email = i.email where c.k = 'open'), 'sent',
  'refused claims left the invite open');

-- The claim itself, with the pending session of the sign-up.
select pg_temp.as_new_account('user_new1', ' OPEN@example.com ');
select is(public.claim_captain_invite(' aaaaa-aaaa2 '), 'claimed',
  'the new account claims its invite (code and email tidied, email case ignored)');
select pg_temp.as_owner();
select results_eq(
  $$select u.display_name, u.status::text from public.users u
    join public.user_identities ui on ui.user_id = u.id where ui.provider = 'clerk' and ui.external_id = 'user_new1'$$,
  $$values ('Juana Open-Test'::text, 'active'::text)$$, 'a user with the invited name, linked to the account');
select results_eq(
  $$select a.status::text, a.barangay_id = i.barangay_id, i.status::text
    from public.captain_applications a join public.captain_invites i on i.id = a.invite_id
    join public.user_identities ui on ui.user_id = a.user_id where ui.external_id = 'user_new1'$$,
  $$values ('unfinished'::text, true, 'used'::text)$$, 'an unfinished application for the invite''s barangay; the invite is Used');
select is((select count(*)::int from public.user_roles r join public.user_identities ui on ui.user_id = r.user_id
           where ui.external_id = 'user_new1'), 0, 'an applicant has no role yet');

select pg_temp.as_new_account('user_new2', 'open@example.com');
select is(public.claim_captain_invite('AAAAAAAAA2'), 'used', 'a second claim of the same code finds it Used');
select pg_temp.as_new_account('user_new1', 'open@example.com');
select is(public.claim_captain_invite('AAAAAAAAA2'), 'claimed',
  'a retry by the account that claimed the code: claimed again');
select pg_temp.as_owner();
select is((select count(*)::int from public.users u join public.user_identities ui on ui.user_id = u.id
           where ui.external_id = 'user_new1')
          + (select count(*)::int from public.captain_applications), 2,
  'the retry wrote nothing twice (one user, one application)');
select pg_temp.as_new_account('user_new1', 'open2@example.com');
select is(public.claim_captain_invite('GGGGGGGGG8'), 'already_linked',
  'the applicant cannot claim a second invite');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[1,1]}');
select throws_ok(
  $$select * from public.admin_resend_captain_invite((select i.id from public.captain_invites i where i.email = 'open@example.com'))$$,
  'P0001', null, 'an admin cannot Resend a claimed (Used) invite');
select pg_temp.as_anon();
select results_eq($$select outcome from public.check_captain_invite_code('AAAAAAAAA2', pg_temp.ip(4))$$,
  $$values ('used'::text)$$, 'the claimed code now checks as used');

-- A Not sent invite still works (decision 2.2.0); a long name is cut to 80 characters.
select pg_temp.as_new_account('user_new3', 'mixed.case@example.com');
select is(public.claim_captain_invite('FFFFFFFFF7'), 'claimed', 'a Not sent invite can be claimed');
select pg_temp.as_owner();
select is((select char_length(u.display_name) from public.users u join public.user_identities ui on ui.user_id = u.id
           where ui.external_id = 'user_new3'), 79, 'a name over 80 characters is cut and trimmed');

-- ── Who reads applications ────────────────────────────────────────────────────
select pg_temp.as_new_account('user_new1');
select is((select count(*)::int from public.captain_applications), 0, 'the applicant before 2-step sees nothing');
select pg_temp.as_user('{"sub":"user_new1","role":"authenticated","fva":[1,1],"sts":"pending"}');
select is((select count(*)::int from public.captain_applications), 0, 'a pending session sees nothing, even after 2-step');
select pg_temp.as_user('{"sub":"user_new1","role":"authenticated","fva":[1,1]}');
select results_eq(
  $$select a.status::text, a.barangay_id from public.captain_applications a$$,
  $$select 'unfinished'::text, id from brgy where n = 1$$, 'the applicant with 2-step sees only their own application');
select pg_temp.as_user('{"sub":"user_resident","role":"authenticated","fva":[1,1]}');
select is((select count(*)::int from public.captain_applications), 0, 'a resident sees none');
select pg_temp.as_user('{"sub":"user_captain","role":"authenticated","fva":[1,1]}');
select is((select count(*)::int from public.captain_applications), 0, 'a captain of another barangay sees none');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[1,-1]}');
select is((select count(*)::int from public.captain_applications), 0, 'an admin without 2-step sees none');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[1,1],"sts":"pending"}');
select is((select count(*)::int from public.captain_applications), 0, 'an admin with a pending session sees none');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[1,1]}');
select is((select count(*)::int from public.captain_applications), 2, 'an admin with 2-step sees all');
select throws_ok($$update public.captain_applications set status = 'activated'$$, '42501', null,
  'not even an admin changes an application directly');
select pg_temp.as_anon();
select throws_ok('select * from public.captain_applications', '42501', null, 'anon cannot read applications');
select pg_temp.as_owner();

-- ── An open application blocks the barangay (review of 2.2.1) ────────────────
-- Barangay 1 has user_new1's unfinished application; an invite sent for it anyway
-- (as before the guard) is refused at the claim with a final answer.
insert into public.captain_invites (barangay_id, full_name, email, language, code_hash, status, expires_at, created_by, send_id)
select b.id, 'Juana Again-Test', 'again@example.com', 'en', encode(extensions.digest('HHHHHHHHH9', 'sha256'), 'hex'), 'sent',
       now() + interval '7 days', '00000000-0000-0000-0000-0000000000a1', gen_random_uuid()
from brgy b where b.n = 1;
select pg_temp.as_new_account('user_new4', 'again@example.com');
select is(public.claim_captain_invite('HHHHHHHHH9'), 'application_open',
  'a claim for a barangay with an open application is refused, not stuck on the unique index');
select pg_temp.as_user('{"sub":"user_admin","role":"authenticated","fva":[1,1]}');
select throws_ok(
  $$select * from public.admin_create_captain_invite((select id from brgy where n = 1), 'Juana Third-Test', 'third@example.com', 'en')$$,
  'P0001', 'barangay has an open captain application', 'an admin cannot invite a barangay with an open application');
select throws_ok(
  $$select * from public.admin_resend_captain_invite((select ci.id from public.captain_invites ci join brgy b on b.id = ci.barangay_id
                                                     where b.n = 1 and ci.status = 'sent'))$$,
  'P0001', 'barangay has an open captain application', 'nor resend an invite for it');
select is(
  (select s.state from public.admin_invite_barangays(
     (select p.psgc_code from public.provinces p join public.cities c on c.province_id = p.id
      join public.barangays b on b.city_id = c.id join brgy on brgy.id = b.id where brgy.n = 1)) s
   where s.barangay_id = (select id from brgy where n = 1)),
  'application_open', 'the invite picker shows the barangay as Application in progress');

-- ── Tries per account ─────────────────────────────────────────────────────────
select pg_temp.as_new_account('user_new5', 'x@example.com');
select is(
  (select array_agg(public.claim_captain_invite('ZZZZZZZZZ2') order by g) from generate_series(1, 11) g),
  array['wrong', 'wrong', 'wrong', 'wrong', 'wrong', 'wrong', 'wrong', 'wrong', 'wrong', 'wrong', 'rate_limited'],
  'a new account gets 10 claims an hour, whatever the code');
select pg_temp.as_owner();

select * from finish();
rollback;
