-- Slice 2.2.5 (story 2.2, #45): the captain's claim reads the email from the Clerk
-- session token (claim "email" = {{user.primary_email_address}}, set on the Clerk
-- development instance on 2026-12-21; the production instance needs the same) instead
-- of an argument our server passed. A direct call can no longer claim with an email
-- that isn't the account's. Same body as 2.2.1 otherwise.

drop function public.claim_captain_invite(text, text);

create function public.claim_captain_invite(p_code text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  account text := auth.jwt() ->> 'sub';
  -- The account's verified primary email, from the Clerk session token (claim set
  -- in the Clerk dashboard: docs/setup/accounts.md).
  token_email text := lower(btrim(auth.jwt() ->> 'email'));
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
  elsif token_email is null or token_email = '' then
    -- Our setup is wrong (the Clerk instance has no email claim), not the person:
    -- an error, so the server keeps the new account and logs it; a retry works once
    -- the claim is set. A mismatch below is final and deletes the account.
    raise exception 'the session token has no email claim' using errcode = 'P0001', hint = 'email_claim_missing';
  elsif lower(inv.email) <> token_email then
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
comment on function public.claim_captain_invite(text) is
  'Join page (story 2.2): the new account claims its invite: user, Clerk link, unfinished application, invite Used. Outcomes: claimed, already_linked, rate_limited (10 per account per hour), wrong, used, revoked, expired, email_mismatch, application_open. Compares the invite with the token''s email claim; P0001 with hint email_claim_missing when the token has none. 42501 without a token.';
revoke all on function public.claim_captain_invite(text) from public, anon;
grant execute on function public.claim_captain_invite(text) to authenticated;
