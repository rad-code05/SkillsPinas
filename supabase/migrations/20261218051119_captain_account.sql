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
    return 'email_mismatch';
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
  'Join page (story 2.2): the new account claims its invite: user, Clerk link, unfinished application, invite Used. Outcomes: claimed, already_linked, wrong, used, revoked, expired, email_mismatch. 42501 without a token.';
revoke all on function public.claim_captain_invite(text, text) from public, anon;
grant execute on function public.claim_captain_invite(text, text) to authenticated;
