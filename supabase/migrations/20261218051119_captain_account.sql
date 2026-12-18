-- Slice 2.2.1 (story 2.2, #45): the captain's account.
--
-- After a valid code the join page goes on in three database steps:
--   1. begin_captain_join(code, ip_hash): the "Continue" check. Same rules and the
--      same per-IP and global tries as check_captain_invite_code; for an open invite
--      it also returns the invite's email, which the server needs for the Clerk
--      invitation ticket and the page shows as the fixed sign-in email. The code
--      holder got the code in that mailbox, so the email tells them nothing new.
--   2. (Clerk) the browser signs up with the ticket and a password.
--   3. claim_captain_invite(code, email), as the new account (its session is still
--      pending: 2-step isn't set up yet). Refuses an account already linked to a
--      user, checks the code again and that the account's email (read from Clerk by
--      our server) is the invite's, then in one transaction: the user (name from the
--      invite), the link to the Clerk account, the application (unfinished) and the
--      invite set to Used. A second claim of the same code finds it Used.
--
-- captain_applications holds one row per claimed invite. Its statuses follow the one
-- status list of docs/phases/phase-2.md section 4. The applicant reads only their
-- own row, and only with an active, 2-step-verified session; admins read all.

-- ── Tries: one counter for the code check and the "Continue" check ─────────────
-- The body of 2.2.0's check, unchanged, as an internal helper: null = go on;
-- 'rate_limited' (10 per ip hash per hour) or 'busy' (1,000 in all) = refused.
create function app.spend_join_code_try(p_ip_hash text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  per_ip_limit constant integer := 10;
  global_limit constant integer := 1000;
  this_hour constant timestamptz := date_trunc('hour', now());
  tries_now integer;
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'ip hash must be 64 lowercase hex characters' using errcode = '22023';
  end if;

  delete from app.join_code_tries t where t.hour < this_hour;

  -- Cap reached: answer without writing anything.
  select t.tries into tries_now from app.join_code_tries t where t.hour = this_hour and t.bucket = 'global';
  if coalesce(tries_now, 0) >= global_limit then
    return 'busy';
  end if;

  insert into app.join_code_tries as t (bucket, hour, tries) values (p_ip_hash, this_hour, 1)
    on conflict (hour, bucket) do update set tries = t.tries + 1
    returning t.tries into tries_now;
  if tries_now > per_ip_limit then
    return 'rate_limited';
  end if;

  insert into app.join_code_tries as t (bucket, hour, tries) values ('global', this_hour, 1)
    on conflict (hour, bucket) do update set tries = t.tries + 1
    returning t.tries into tries_now;
  if tries_now > global_limit then
    return 'busy';
  end if;
  return null;
end
$$;

-- Spaces and hyphens dropped, upper case (as the app does); null if not a whole code.
create function app.clean_invite_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when c ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$' then c end
  from (select upper(regexp_replace(left(coalesce(p_code, ''), 64), '[[:space:]-]', '', 'g')) as c) s
$$;

-- Internal only (the schema-wide grant of the baseline reaches new functions).
revoke all on function app.spend_join_code_try(text) from public, anon, authenticated, service_role;
revoke all on function app.clean_invite_code(text) from public, anon, authenticated, service_role;

create or replace function public.check_captain_invite_code(p_code text, p_ip_hash text)
returns table (
  outcome text,
  full_name text,
  barangay_name text,
  city_name text,
  expires_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  refused text;
  clean text;
  inv record;
begin
  refused := app.spend_join_code_try(p_ip_hash);
  if refused is not null then
    return query select refused, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  clean := app.clean_invite_code(p_code);
  if clean is null then
    return query select 'wrong'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  select ci.status, ci.expires_at, ci.full_name, b.name as barangay, c.name as city
    into inv
    from public.captain_invites ci
    join public.barangays b on b.id = ci.barangay_id
    join public.cities c on c.id = b.city_id
    where ci.code_hash = encode(extensions.digest(clean, 'sha256'), 'hex');

  if not found then
    return query select 'wrong'::text, null::text, null::text, null::text, null::timestamptz;
  elsif inv.status = 'used' then
    return query select 'used'::text, null::text, null::text, null::text, null::timestamptz;
  elsif inv.status = 'revoked' then
    return query select 'revoked'::text, null::text, null::text, null::text, null::timestamptz;
  elsif inv.status = 'expired' or inv.expires_at <= now() then
    return query select 'expired'::text, null::text, null::text, null::text, null::timestamptz;
  else
    return query select 'valid'::text, inv.full_name, inv.barangay, inv.city, inv.expires_at;
  end if;
end
$$;

-- ── Applications ──────────────────────────────────────────────────────────────
create type public.captain_application_status as enum ('unfinished', 'awaiting_check', 'returned', 'rejected', 'activated');

create table public.captain_applications (
  id uuid primary key default gen_random_uuid(),
  invite_id uuid not null unique references public.captain_invites (id),
  barangay_id uuid not null references public.barangays (id),
  user_id uuid not null references public.users (id) on delete cascade,
  status public.captain_application_status not null default 'unfinished',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.captain_applications is
  'A captain''s application (story 2.2): made by claim_captain_invite when the account is created. The applicant reads their own row with a 2-step session; admins read all. No direct writes.';

-- One open application per barangay and per person.
create unique index captain_applications_one_open_per_barangay
  on public.captain_applications (barangay_id) where status in ('unfinished', 'awaiting_check', 'returned');
create unique index captain_applications_one_open_per_user
  on public.captain_applications (user_id) where status in ('unfinished', 'awaiting_check', 'returned');
create index captain_applications_user_idx on public.captain_applications (user_id);

alter table public.captain_applications enable row level security;
revoke all on public.captain_applications from public, anon, authenticated, service_role;
grant select on public.captain_applications to authenticated;

create policy "captain_applications: own with 2-step, admins all" on public.captain_applications
  for select to authenticated
  using (
    (user_id = app.current_user_id() and app.second_factor_verified() and app.session_active())
    or app.is_admin()
  );

-- ── 1. "Continue": the code again, and the email for the ticket ────────────────
create function public.begin_captain_join(p_code text, p_ip_hash text)
returns table (outcome text, email text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  refused text;
  clean text;
  inv record;
begin
  refused := app.spend_join_code_try(p_ip_hash);
  if refused is not null then
    return query select refused, null::text;
    return;
  end if;

  clean := app.clean_invite_code(p_code);
  if clean is null then
    return query select 'wrong'::text, null::text;
    return;
  end if;

  select ci.status, ci.expires_at, ci.email into inv
    from public.captain_invites ci
    where ci.code_hash = encode(extensions.digest(clean, 'sha256'), 'hex');

  if not found then
    return query select 'wrong'::text, null::text;
  elsif inv.status = 'used' then
    return query select 'used'::text, null::text;
  elsif inv.status = 'revoked' then
    return query select 'revoked'::text, null::text;
  elsif inv.status = 'expired' or inv.expires_at <= now() then
    return query select 'expired'::text, null::text;
  else
    return query select 'valid'::text, inv.email;
  end if;
end
$$;
comment on function public.begin_captain_join(text, text) is
  'Join page "Continue" (story 2.2): the code check again (same tries), with the invite''s email for an open invite. 22023 on a malformed ip hash.';
revoke all on function public.begin_captain_join(text, text) from public;
grant execute on function public.begin_captain_join(text, text) to anon, authenticated;

-- ── 3. Claim: account, application and Used, in one transaction ──────────────
create function public.claim_captain_invite(p_code text, p_email text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  account text := auth.jwt() ->> 'sub';
  clean text;
  inv record;
  new_user uuid;
begin
  if account is null or account = '' then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  clean := app.clean_invite_code(p_code);

  -- An account that already belongs to someone (an admin, a captain) never claims.
  -- The one exception makes a retry safe: the account that claimed this very code
  -- (its answer was lost) gets 'claimed' again, and nothing is written twice.
  if exists (select 1 from public.user_identities ui where ui.provider = 'clerk' and ui.external_id = account) then
    if exists (
      select 1
      from public.user_identities ui
      join public.captain_applications a on a.user_id = ui.user_id
      join public.captain_invites ci on ci.id = a.invite_id
      where ui.provider = 'clerk' and ui.external_id = account
        and ci.code_hash = encode(extensions.digest(clean, 'sha256'), 'hex')
    ) then
      return 'claimed';
    end if;
    return 'already_linked';
  end if;

  -- Tries per account (review of 2.2.1): 10 an hour, in the same counter as the code
  -- checks (its own bucket, and the global cap), whatever the code. A direct call
  -- through the API can't guess codes faster than the join page.
  if app.spend_join_code_try(encode(extensions.digest('claim:' || account, 'sha256'), 'hex')) is not null then
    return 'rate_limited';
  end if;

  if clean is null then
    return 'wrong';
  end if;

  -- Locked: two claims of one code at once run one after the other.
  select ci.id, ci.status, ci.expires_at, ci.email, ci.full_name, ci.barangay_id into inv
    from public.captain_invites ci
    where ci.code_hash = encode(extensions.digest(clean, 'sha256'), 'hex')
    for update;

  if not found then
    return 'wrong';
  elsif inv.status = 'used' then
    return 'used';
  elsif inv.status = 'revoked' then
    return 'revoked';
  elsif inv.status = 'expired' or inv.expires_at <= now() then
    return 'expired';
  elsif lower(inv.email) <> lower(btrim(coalesce(p_email, ''))) then
    -- Defence in depth only: our server reads the email from Clerk, but a direct call
    -- could pass any (follow-up for 2.2.3: read it from the session token).
    return 'email_mismatch';
  elsif exists (select 1 from public.captain_applications a
                where a.barangay_id = inv.barangay_id and a.status in ('unfinished', 'awaiting_check', 'returned')) then
    -- Someone else's application is open for this barangay (an invite sent before
    -- section 4's guard existed): a final refusal, not the unique index's error.
    return 'application_open';
  end if;

  -- users.display_name allows 80 characters, invites 120.
  insert into public.users (display_name) values (btrim(left(btrim(inv.full_name), 80))) returning id into new_user;
  insert into public.user_identities (provider, external_id, user_id) values ('clerk', account, new_user);
  insert into public.captain_applications (invite_id, barangay_id, user_id) values (inv.id, inv.barangay_id, new_user);
  update public.captain_invites set status = 'used' where id = inv.id;
  return 'claimed';
end
$$;
comment on function public.claim_captain_invite(text, text) is
  'Join page (story 2.2): the new account claims its invite: user, Clerk link, unfinished application, invite Used. Outcomes: claimed, already_linked, rate_limited (10 per account per hour), wrong, used, revoked, expired, email_mismatch, application_open. 42501 without a token.';
revoke all on function public.claim_captain_invite(text, text) from public, anon;
grant execute on function public.claim_captain_invite(text, text) to authenticated;


-- ── 4. An open application blocks a new invite (review of 2.2.1, user 2026-12-18) ─
-- A claimed invite is Used, so without this the admin could invite the barangay
-- again, and the new captain's claim would hit the one-open-application index for
-- ever. Create and resend now refuse with hint 'open_application', and the picker
-- shows the barangay as 'application_open'. Same bodies as 2.1.0/2.1.1 otherwise;
-- create or replace keeps their grants.
create or replace function public.admin_create_captain_invite(
  p_barangay_id uuid,
  p_full_name text,
  p_email text,
  p_language text
)
returns table (invite_id uuid, send_id uuid, code text, expires_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  new_code text := app.new_captain_invite_code();
  new_id uuid := gen_random_uuid();
  new_send uuid := gen_random_uuid();
  new_expires timestamptz := now() + interval '7 days';
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  perform app.claim_captain_invite_send();
  if p_barangay_id is null or not exists (select 1 from public.barangays b where b.id = p_barangay_id) then
    raise exception 'unknown barangay' using errcode = '22023';
  end if;
  if exists (select 1 from public.user_roles r where r.role = 'captain' and r.barangay_id = p_barangay_id) then
    raise exception 'barangay already has a captain' using errcode = 'P0001', hint = 'has_captain';
  end if;
  if exists (select 1 from public.captain_applications a
             where a.barangay_id = p_barangay_id and a.status in ('unfinished', 'awaiting_check', 'returned')) then
    raise exception 'barangay has an open captain application' using errcode = 'P0001', hint = 'open_application';
  end if;

  -- An open invite past its date no longer blocks a new one.
  update public.captain_invites ci set status = 'expired'
    where ci.barangay_id = p_barangay_id and ci.status in ('not_sent', 'sent') and ci.expires_at <= now();
  if exists (select 1 from public.captain_invites ci
             where ci.barangay_id = p_barangay_id and ci.status in ('not_sent', 'sent')) then
    raise exception 'barangay has an open invite' using errcode = 'P0001', hint = 'open_invite';
  end if;

  insert into public.captain_invites (id, barangay_id, full_name, email, language, code_hash, expires_at, created_by, send_id)
  values (new_id, p_barangay_id, btrim(p_full_name), lower(btrim(p_email)), p_language,
          encode(extensions.digest(new_code, 'sha256'), 'hex'), new_expires, app.current_user_id(), new_send);
  insert into public.captain_invite_events (id, invite_id, action, admin_id)
  values (new_send, new_id, 'created', app.current_user_id());

  return query select new_id, new_send, new_code, new_expires;
end
$$;

create or replace function public.admin_resend_captain_invite(p_invite_id uuid)
returns table (
  invite_id uuid,
  send_id uuid,
  code text,
  expires_at timestamptz,
  full_name text,
  email text,
  language text,
  barangay_name text,
  city_name text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  inv public.captain_invites%rowtype;
  new_code text := app.new_captain_invite_code();
  new_send uuid := gen_random_uuid();
  new_expires timestamptz := now() + interval '7 days';
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  perform app.claim_captain_invite_send();

  select * into inv from public.captain_invites ci where ci.id = p_invite_id for update;
  if not found then
    raise exception 'no invite with that id' using errcode = '22023';
  end if;
  if inv.status in ('used', 'revoked') then
    raise exception 'used or revoked invites can''t be resent' using errcode = 'P0001', hint = 'not_resendable';
  end if;
  if exists (select 1 from public.user_roles r where r.role = 'captain' and r.barangay_id = inv.barangay_id) then
    raise exception 'barangay already has a captain' using errcode = 'P0001', hint = 'has_captain';
  end if;
  if exists (select 1 from public.captain_applications a
             where a.barangay_id = inv.barangay_id and a.status in ('unfinished', 'awaiting_check', 'returned')) then
    raise exception 'barangay has an open captain application' using errcode = 'P0001', hint = 'open_application';
  end if;
  -- An expired invite comes back only if no other invite is open for its barangay.
  update public.captain_invites ci set status = 'expired'
    where ci.barangay_id = inv.barangay_id and ci.id <> inv.id
      and ci.status in ('not_sent', 'sent') and ci.expires_at <= now();
  if exists (select 1 from public.captain_invites ci
             where ci.barangay_id = inv.barangay_id and ci.id <> inv.id and ci.status in ('not_sent', 'sent')) then
    raise exception 'barangay has another open invite' using errcode = 'P0001', hint = 'open_invite';
  end if;

  insert into public.captain_invite_events (id, invite_id, action, admin_id)
  values (new_send, inv.id, 'resent', app.current_user_id());
  update public.captain_invites ci
    set code_hash = encode(extensions.digest(new_code, 'sha256'), 'hex'),
        expires_at = new_expires,
        status = 'not_sent',
        sent_at = null,
        send_id = new_send
    where ci.id = inv.id;

  return query
    select inv.id, new_send, new_code, new_expires, inv.full_name, inv.email, inv.language, b.name, c.name
    from public.barangays b join public.cities c on c.id = b.city_id
    where b.id = inv.barangay_id;
end
$$;

create or replace function public.admin_invite_barangays(p_province_code text)
returns table (barangay_id uuid, barangay_name text, city_name text, state text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
    select b.id, b.name, c.name,
      case
        when exists (select 1 from public.user_roles r where r.role = 'captain' and r.barangay_id = b.id) then 'has_captain'
        when exists (select 1 from public.captain_applications a where a.barangay_id = b.id
                     and a.status in ('unfinished', 'awaiting_check', 'returned')) then 'application_open'
        when exists (select 1 from public.captain_invites ci where ci.barangay_id = b.id
                     and ci.status = 'sent' and ci.expires_at > now()) then 'invite_sent'
        when exists (select 1 from public.captain_invites ci where ci.barangay_id = b.id
                     and ci.status = 'not_sent' and ci.expires_at > now()) then 'invite_not_sent'
        else 'no_captain'
      end
    from public.barangays b
    join public.cities c on c.id = b.city_id
    join public.provinces p on p.id = c.province_id
    where p.psgc_code = p_province_code
    order by b.search_name, c.name, b.id;
end
$$;
