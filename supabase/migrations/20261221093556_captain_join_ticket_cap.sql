-- Slice 2.2.5 (story 2.2, #45): at most 5 Clerk sign-up tickets per invite per clock
-- hour. Each valid "Continue" on the join makes one Clerk invitation (about 100 an
-- hour per Clerk instance), while the code checks allow 1,000 an hour in all: one
-- holder of a valid code with many IP addresses could use up Clerk's quota. The 6th
-- valid begin in an hour answers rate_limited ("Too many tries"). Reusing a ticket
-- instead was turned down: it would store a live credential.
--
-- Counted in app.join_tickets per invite and clock hour (no personal data); rows of
-- past hours are deleted by the next begin and by the daily cleanup.

create table app.join_tickets (
  hour timestamptz not null,
  invite_id uuid not null references public.captain_invites (id) on delete cascade,
  tickets integer not null check (tickets > 0),
  -- hour first, so deleting past hours uses the index.
  primary key (hour, invite_id)
);
create index join_tickets_invite_id on app.join_tickets (invite_id);
comment on table app.join_tickets is
  'Clerk sign-up tickets per captain invite and clock hour (slice 2.2.5). Written only by begin_captain_join; past hours deleted there and by cleanup_daily.';
alter table app.join_tickets enable row level security;
revoke all on app.join_tickets from public, anon, authenticated, service_role;

-- Same body as 2.2.1, plus the ticket cap; create or replace keeps the grants.
create or replace function public.begin_captain_join(p_code text, p_ip_hash text)
returns table (outcome text, email text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  ticket_limit constant integer := 5;
  this_hour constant timestamptz := date_trunc('hour', now());
  refused text;
  clean text;
  inv record;
  tickets_now integer;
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

  select ci.id, ci.status, ci.expires_at, ci.email into inv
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
    -- Each valid answer becomes one Clerk sign-up ticket: at most 5 per invite an hour.
    delete from app.join_tickets t where t.hour < this_hour;
    insert into app.join_tickets as t (hour, invite_id, tickets) values (this_hour, inv.id, 1)
      on conflict (hour, invite_id) do update set tickets = t.tickets + 1
      returning t.tickets into tickets_now;
    if tickets_now > ticket_limit then
      return query select 'rate_limited'::text, null::text;
    else
      return query select 'valid'::text, inv.email;
    end if;
  end if;
end
$$;
comment on function public.begin_captain_join(text, text) is
  'Join page "Continue" (story 2.2): the code check again (same tries), with the invite''s email for an open invite; at most 5 valid answers (sign-up tickets) per invite per clock hour, then rate_limited. 22023 on a malformed ip hash.';

-- Same as 2.2.2, plus the past hours of join_tickets.
create or replace function public.cleanup_daily()
returns table (path text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from app.join_code_tries t where t.hour < date_trunc('hour', now());
  delete from app.join_tickets t where t.hour < date_trunc('hour', now());
  delete from app.proof_upload_reservations r where r.reserved_at < now() - interval '1 day';

  return query
    select o.name
    from storage.objects o
    left join public.application_documents d on d.storage_path = o.name
    left join public.captain_applications a on a.id = d.application_id
    where o.bucket_id = 'proof-of-office'
      and o.created_at < now() - interval '24 hours'
      and (d.id is null or a.status = 'unfinished')
    order by o.created_at
    limit 1000;
end
$$;
comment on function public.cleanup_daily() is
  'Daily job (slice 2.2.2): deletes past hours'' join-code tries and join tickets and day-old upload reservations; returns up to 1,000 proof-of-office paths to delete (older than 24 hours and unfinished, or with no document row). Service role only.';
