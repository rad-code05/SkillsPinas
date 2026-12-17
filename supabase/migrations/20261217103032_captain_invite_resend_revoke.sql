-- Slice 2.1.1 (story 2.1, #44): the sent-invites list, resend, revoke, who did what
-- and when, and at most 20 invites or resends per admin per hour.
--
-- captain_invite_events is the record of every invite, resend and revoke (which
-- admin, when). It is also the rate-limit counter: invites and resends by the
-- calling admin in the last hour, counted under a per-admin advisory lock so two
-- requests at once can't both take the 20th place (no new service, no extra table).
--
-- Every send (the first invite and each resend) has its own id, send_id, which is
-- the id of its event. The app puts it in the email's idempotency key (a fixed key
-- per invite would make Resend replay the first email, old code included, for 24
-- hours) and passes it back to admin_mark_captain_invite_sent, so a slow first send
-- can't mark a newer code as sent.
--
-- Resend replaces the code (the old one stops working: only the new hash is kept),
-- gives a new 7 days and works on Not sent, Sent and Expired invites. Used and
-- revoked invites can't be resent. Revoke works on open invites (Not sent, Sent) not
-- past their date.
-- "Expired" is still derived from expires_at in what the list returns.

create type public.captain_invite_action as enum ('created', 'resent', 'revoked');

create table public.captain_invite_events (
  id uuid primary key default gen_random_uuid(),
  invite_id uuid not null references public.captain_invites (id),
  action public.captain_invite_action not null,
  admin_id uuid not null references public.users (id),
  created_at timestamptz not null default now()
);

comment on table public.captain_invite_events is
  'Who invited, resent or revoked a captain invite, and when (story 2.1). Also the 20-per-hour counter. Admins read it; written only by the captain-invite functions.';

create index captain_invite_events_invite_idx on public.captain_invite_events (invite_id, created_at);
create index captain_invite_events_rate_idx on public.captain_invite_events (admin_id, created_at)
  where action in ('created', 'resent');

alter table public.captain_invite_events enable row level security;
revoke all on public.captain_invite_events from public, anon, authenticated, service_role;
grant select on public.captain_invite_events to authenticated;
create policy "captain_invite_events: admins read" on public.captain_invite_events
  for select to authenticated using ((select app.is_admin()));

-- Invites made in 2.1.0 get their "created" event; their send_id is that event's id.
alter table public.captain_invites add column send_id uuid;
insert into public.captain_invite_events (invite_id, action, admin_id, created_at)
  select ci.id, 'created', ci.created_by, ci.created_at from public.captain_invites ci;
update public.captain_invites ci set send_id = e.id
  from public.captain_invite_events e where e.invite_id = ci.id and e.action = 'created';
alter table public.captain_invites alter column send_id set not null;
create unique index captain_invites_send_id_key on public.captain_invites (send_id);
-- send_id stays readable like the other columns (never code_hash).
grant select (send_id) on public.captain_invites to authenticated;

comment on table public.captain_invites is
  'Captain invites (story 2.1). Admins read them; code_hash is never granted. Written only through the admin_*_captain_invite functions.';

-- ── Helpers (called only from the functions below, as their owner) ──────────
-- At most 20 invites or resends per admin per hour; P0001 hint rate_limited.
create function app.claim_captain_invite_send()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := app.current_user_id();
begin
  -- One admin's sends queue here for the rest of the transaction.
  perform pg_advisory_xact_lock(hashtextextended('captain_invite_send:' || me::text, 0));
  if (select count(*) from public.captain_invite_events e
      where e.admin_id = me and e.action in ('created', 'resent')
        and e.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'at most 20 invites or resends per hour' using errcode = 'P0001', hint = 'rate_limited';
  end if;
end
$$;

-- A new invite code: 10 characters from an alphabet without look-alikes (no I, O, 0, 1).
create function app.new_captain_invite_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw bytea := extensions.gen_random_bytes(10);
  code text := '';
  i int;
begin
  for i in 0..9 loop
    -- 32 letters, so byte % 32 is unbiased.
    code := code || substr(alphabet, (get_byte(raw, i) % 32) + 1, 1);
  end loop;
  return code;
end
$$;

-- The schema-wide grant in the baseline gives signed-in users every app function;
-- these two are internal.
revoke all on function app.claim_captain_invite_send() from public, anon, authenticated;
revoke all on function app.new_captain_invite_code() from public, anon, authenticated;

-- ── Create an invite (replaces 2.1.0's: rate limit, event, send_id) ─────────
drop function public.admin_create_captain_invite(uuid, text, text, text);

create function public.admin_create_captain_invite(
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

comment on function public.admin_create_captain_invite(uuid, text, text, text) is
  'Admin only (42501). Makes a captain invite and returns its code once, with the send id for the email. P0001 with hint has_captain, open_invite or rate_limited.';

-- ── Resend: new code, old one dead, new 7 days ──────────────────────────────
-- Returns what the email needs. The invite is Not sent until the app marks this send.
create function public.admin_resend_captain_invite(p_invite_id uuid)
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

comment on function public.admin_resend_captain_invite(uuid) is
  'Admin only (42501). New code (old one stops working), new 7 days, status Not sent until marked. 22023 unknown id; P0001 hint not_resendable, has_captain, open_invite or rate_limited.';

-- ── Revoke ───────────────────────────────────────────────────────────────────
create function public.admin_revoke_captain_invite(p_invite_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  -- Open and not past its date: an invite the list shows as Expired can't be revoked.
  update public.captain_invites ci set status = 'revoked'
    where ci.id = p_invite_id and ci.status in ('not_sent', 'sent') and ci.expires_at > now();
  if not found then
    if exists (select 1 from public.captain_invites ci where ci.id = p_invite_id) then
      raise exception 'only open invites can be revoked' using errcode = 'P0001', hint = 'not_revocable';
    end if;
    raise exception 'no invite with that id' using errcode = '22023';
  end if;
  insert into public.captain_invite_events (invite_id, action, admin_id)
  values (p_invite_id, 'revoked', app.current_user_id());
end
$$;

comment on function public.admin_revoke_captain_invite(uuid) is
  'Admin only (42501). Revokes an open invite; its code stops working. 22023 unknown id; P0001 hint not_revocable.';

-- ── Mark a send as delivered (replaces 2.1.0's, which took the invite id) ───
drop function public.admin_mark_captain_invite_sent(uuid);

create function public.admin_mark_captain_invite_sent(p_send_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  update public.captain_invites ci set status = 'sent', sent_at = now()
    where ci.send_id = p_send_id and ci.status = 'not_sent';
  if not found then
    raise exception 'no unsent invite with that send id' using errcode = '22023';
  end if;
end
$$;

comment on function public.admin_mark_captain_invite_sent(uuid) is
  'Admin only (42501). Marks the latest send of a not_sent invite as sent; 22023 if that send is not the latest or the invite is not Not sent.';

-- ── The sent-invites list: one page of 25, newest first, plus the total ──────
-- security invoker: the caller's grants and RLS apply (admins read invites; places
-- are public). Status "expired" is derived for open invites past expires_at.
create function public.admin_list_captain_invites(p_page integer default 1)
returns table (
  invite_id uuid,
  full_name text,
  email text,
  barangay_name text,
  city_name text,
  status text,
  sent_at timestamptz,
  expires_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_page is null or p_page < 1 or p_page > 100000 then
    raise exception 'page must be from 1 to 100000' using errcode = '22023';
  end if;
  return query
    select ci.id, ci.full_name, ci.email, b.name, c.name,
      case when ci.status in ('not_sent', 'sent') and ci.expires_at <= now() then 'expired'
           else ci.status::text end,
      ci.sent_at, ci.expires_at, count(*) over ()
    from public.captain_invites ci
    join public.barangays b on b.id = ci.barangay_id
    join public.cities c on c.id = b.city_id
    order by ci.created_at desc, ci.id desc
    limit 25 offset (p_page - 1) * 25;
end
$$;

comment on function public.admin_list_captain_invites(integer) is
  'Admin only (42501). Sent invites, 25 per page, newest first, with the total; status expired is derived from expires_at.';

revoke all on function public.admin_create_captain_invite(uuid, text, text, text) from public, anon;
revoke all on function public.admin_resend_captain_invite(uuid) from public, anon;
revoke all on function public.admin_revoke_captain_invite(uuid) from public, anon;
revoke all on function public.admin_mark_captain_invite_sent(uuid) from public, anon;
revoke all on function public.admin_list_captain_invites(integer) from public, anon;
grant execute on function public.admin_create_captain_invite(uuid, text, text, text) to authenticated;
grant execute on function public.admin_resend_captain_invite(uuid) to authenticated;
grant execute on function public.admin_revoke_captain_invite(uuid) to authenticated;
grant execute on function public.admin_mark_captain_invite_sent(uuid) to authenticated;
grant execute on function public.admin_list_captain_invites(integer) to authenticated;
