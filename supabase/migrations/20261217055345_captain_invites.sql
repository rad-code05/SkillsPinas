-- Slice 2.1.0 (story 2.1, #44): an admin invites a barangay captain by email.
--
-- The invite code is made here, returned once to the caller (who emails it) and
-- stored only as a SHA-256 hash. Nobody reads code_hash through the API, admins
-- included: it is left out of the column grants. Writes go only through the two
-- security-definer functions below, which check app.is_admin() (admin role +
-- verified second factor + active session, baseline migration).
--
-- Rules (phase-2.md, 2.1): one open invite per barangay (partial unique index);
-- a barangay that already has a captain can't be invited (checked in the function;
-- 2.4 replaces captains later). Codes last 7 days. "Expired" is stored lazily: an
-- open invite past expires_at is marked expired when a new invite is made for its
-- barangay; until then the app shows it as expired from expires_at.

create type public.captain_invite_status as enum ('not_sent', 'sent', 'used', 'expired', 'revoked');

create table public.captain_invites (
  id uuid primary key default gen_random_uuid(),
  barangay_id uuid not null references public.barangays (id),
  full_name text not null check (length(btrim(full_name)) between 2 and 120),
  email text not null check (length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  language text not null check (language in ('en', 'tl', 'ceb')),
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  status public.captain_invite_status not null default 'not_sent',
  expires_at timestamptz not null,
  created_by uuid not null references public.users (id),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

comment on table public.captain_invites is
  'Captain invites (story 2.1). Admins read them; code_hash is never granted. Written only through admin_create_captain_invite and admin_mark_captain_invite_sent.';

create unique index captain_invites_one_open_per_barangay
  on public.captain_invites (barangay_id) where status in ('not_sent', 'sent');
create unique index captain_invites_code_hash_key on public.captain_invites (code_hash);
create index captain_invites_created_at_idx on public.captain_invites (created_at desc);
create index captain_invites_created_by_idx on public.captain_invites (created_by);

alter table public.captain_invites enable row level security;

revoke all on public.captain_invites from public, anon, authenticated, service_role;
-- Every column except code_hash.
grant select (id, barangay_id, full_name, email, language, status, expires_at, created_by, created_at, sent_at)
  on public.captain_invites to authenticated;

create policy "captain_invites: admins read" on public.captain_invites
  for select to authenticated using (app.is_admin());

-- ── Create an invite ─────────────────────────────────────────────────────────
-- Returns the new invite's id and its code (10 characters from an alphabet without
-- look-alikes: no I, O, 0 or 1). The code is never stored or returned again.
create function public.admin_create_captain_invite(
  p_barangay_id uuid,
  p_full_name text,
  p_email text,
  p_language text
)
returns table (invite_id uuid, code text, expires_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw bytea;
  new_code text := '';
  new_id uuid;
  new_expires timestamptz := now() + interval '7 days';
  i int;
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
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

  raw := extensions.gen_random_bytes(10);
  for i in 0..9 loop
    -- 32 letters, so byte % 32 is unbiased.
    new_code := new_code || substr(alphabet, (get_byte(raw, i) % 32) + 1, 1);
  end loop;

  insert into public.captain_invites (barangay_id, full_name, email, language, code_hash, expires_at, created_by)
  values (p_barangay_id, btrim(p_full_name), lower(btrim(p_email)), p_language,
          encode(extensions.digest(new_code, 'sha256'), 'hex'), new_expires, app.current_user_id())
  returning id into new_id;

  return query select new_id, new_code, new_expires;
end
$$;

comment on function public.admin_create_captain_invite(uuid, text, text, text) is
  'Admin only (42501). Makes a captain invite and returns its code once. P0001 with hint has_captain or open_invite when the barangay can''t be invited.';

-- ── Mark an invite as sent ───────────────────────────────────────────────────
-- Called after the email went out. An invite whose email failed stays not_sent.
create function public.admin_mark_captain_invite_sent(p_invite_id uuid)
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
    where ci.id = p_invite_id and ci.status = 'not_sent';
  if not found then
    raise exception 'no unsent invite with that id' using errcode = '22023';
  end if;
end
$$;

comment on function public.admin_mark_captain_invite_sent(uuid) is
  'Admin only (42501). Marks a not_sent invite as sent; 22023 if there is none.';

-- ── Barangays for the invite form ────────────────────────────────────────────
-- Every barangay of one province with what the picker shows next to it:
-- has_captain, invite_sent, invite_not_sent (open invites only, not past their
-- date) or no_captain. Security definer because admins don't read other people's
-- roles through RLS; it returns no personal data.
create function public.admin_invite_barangays(p_province_code text)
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

comment on function public.admin_invite_barangays(text) is
  'Admin only (42501). The barangays of one province with their invite state, for the invite form.';

revoke all on function public.admin_create_captain_invite(uuid, text, text, text) from public, anon;
revoke all on function public.admin_mark_captain_invite_sent(uuid) from public, anon;
revoke all on function public.admin_invite_barangays(text) from public, anon;
grant execute on function public.admin_create_captain_invite(uuid, text, text, text) to authenticated;
grant execute on function public.admin_mark_captain_invite_sent(uuid) to authenticated;
grant execute on function public.admin_invite_barangays(text) to authenticated;
