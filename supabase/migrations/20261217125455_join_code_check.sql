-- Slice 2.2.0 (story 2.2, #45): the join page's invite-code check, with rate limits.
--
-- check_captain_invite_code(code, ip_hash) is the only way to ask about a code. It
-- answers "wrong" for anything that isn't a whole code of a known invite; used,
-- expired and revoked only when the whole code matches; and for an open invite the
-- invite card (invited name, barangay, city, expiry). It never returns the hash, the
-- email or another invite's data.
--
-- Rate limits, counted in app.join_code_tries per clock hour:
--   * 10 tries per IP address: the app passes an HMAC-SHA256 of the visitor's IP
--     (key IP_HASH_KEY, only on the server), so no IP address is stored. The 11th
--     try in an hour is refused.
--   * 1,000 tries in all: the hard limit. Anyone can call this function with the
--     public key and pick their own ip_hash, so the per-IP limit holds for traffic
--     through the app only (decided 2026-12-17). Guessing stays hopeless: 32^10
--     (about 10^15) codes.
-- The global count is read first: once the cap is reached a call writes nothing, so
-- made-up hashes can't grow the table past about 1,000 rows an hour. A try refused
-- per IP isn't counted against the global cap. Rows of past hours are deleted by the
-- next call, and by the daily cleanup job (slice 2.2.2) when nobody calls.

create table app.join_code_tries (
  bucket text not null check (bucket = 'global' or bucket ~ '^[0-9a-f]{64}$'),
  hour timestamptz not null,
  tries integer not null check (tries > 0),
  -- hour first, so deleting past hours uses the index.
  primary key (hour, bucket)
);
comment on table app.join_code_tries is
  'Join code tries per keyed IP hash (or ''global'') and clock hour (story 2.2). No IP addresses. Written only by check_captain_invite_code.';
alter table app.join_code_tries enable row level security;
revoke all on app.join_code_tries from public, anon, authenticated, service_role;

create function public.check_captain_invite_code(p_code text, p_ip_hash text)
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
  per_ip_limit constant integer := 10;
  global_limit constant integer := 1000;
  this_hour constant timestamptz := date_trunc('hour', now());
  tries_now integer;
  clean text;
  inv record;
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'ip hash must be 64 lowercase hex characters' using errcode = '22023';
  end if;

  delete from app.join_code_tries t where t.hour < this_hour;

  -- Cap reached: answer without writing anything.
  select t.tries into tries_now from app.join_code_tries t where t.hour = this_hour and t.bucket = 'global';
  if coalesce(tries_now, 0) >= global_limit then
    return query select 'busy'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  insert into app.join_code_tries as t (bucket, hour, tries) values (p_ip_hash, this_hour, 1)
    on conflict (hour, bucket) do update set tries = t.tries + 1
    returning t.tries into tries_now;
  if tries_now > per_ip_limit then
    return query select 'rate_limited'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  insert into app.join_code_tries as t (bucket, hour, tries) values ('global', this_hour, 1)
    on conflict (hour, bucket) do update set tries = t.tries + 1
    returning t.tries into tries_now;
  if tries_now > global_limit then
    return query select 'busy'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  -- Same form as the app's: spaces and hyphens dropped, upper case.
  clean := upper(regexp_replace(left(coalesce(p_code, ''), 64), '[[:space:]-]', '', 'g'));
  if clean !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$' then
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
comment on function public.check_captain_invite_code(text, text) is
  'Join page (story 2.2): wrong / used / expired / revoked / valid (+ invite card), or rate_limited (10 per ip hash per hour) / busy (1,000 per hour in all). 22023 on a malformed ip hash.';
revoke all on function public.check_captain_invite_code(text, text) from public;
grant execute on function public.check_captain_invite_code(text, text) to anon, authenticated;
