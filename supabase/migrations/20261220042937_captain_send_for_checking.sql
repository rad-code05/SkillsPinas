-- Slice 2.2.3 (story 2.2, #45): "Send for checking".
--
-- The captain ticks the attestation and sends the application: status unfinished →
-- awaiting_check, with the time sent and the time attested. Our server then emails
-- the admins (barangay and a sign-in link only).
--
-- Race with the daily cleanup (2.2.2's review): cleanup_daily() lists files of
-- unfinished applications older than 24 hours, then the job deletes them through
-- the Storage API. So sending refuses while any recorded file is older than 23 hours
-- (or already gone) and names those documents for a new upload: a file that can
-- still be sent is at least an hour away from the cleanup's list. Ages come from
-- storage.objects.created_at, the same clock the cleanup uses.

-- ── Columns and the updated_at trigger ────────────────────────────────────────
alter table public.captain_applications
  add column submitted_at timestamptz,
  add column attested_at timestamptz,
  add constraint captain_applications_sent_attested check (submitted_at is null or attested_at is not null);
comment on column public.captain_applications.submitted_at is 'When the captain sent the application for checking (latest send).';
comment on column public.captain_applications.attested_at is 'When the captain ticked "The information is true and I am the current barangay captain" (latest send).';

create function app.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;
revoke all on function app.touch_updated_at() from public, anon, authenticated, service_role;

create trigger captain_applications_touch_updated_at
  before update on public.captain_applications
  for each row execute function app.touch_updated_at();

-- ── Send for checking ─────────────────────────────────────────────────────────
-- Outcomes:
--   sent          now awaiting_check (its id, barangay, city and time, for the admins' email);
--   already_sent  it was already awaiting_check (a retry after a lost answer): same data;
--   not_open      no unfinished or awaiting_check application of this account;
--   not_attested  the attestation tick is missing;
--   files_expired kinds = the recorded documents older than 23 hours or gone: upload again;
--   id_missing    no government ID recorded.
-- 42501 without an active 2-step session.
create function public.submit_captain_application(p_attested boolean)
returns table (outcome text, kinds public.proof_document_kind[], application_id uuid, barangay_name text, city_name text, sent_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  found_app record;
  stale public.proof_document_kind[];
  now_sent timestamptz := now();
begin
  if not (app.second_factor_verified() and app.session_active()) then
    -- The hint tells this refusal apart from a missing grant (also 42501): only this
    -- one means "signed out" to the app.
    raise exception '2-step session required' using errcode = '42501', hint = 'session_required';
  end if;

  -- Locked: two sends at once run one after the other; record_proof_document locks the same row.
  select a.id, a.status, a.submitted_at, b.name as barangay, c.name as city into found_app
    from public.captain_applications a
    join public.barangays b on b.id = a.barangay_id
    join public.cities c on c.id = b.city_id
    where a.user_id = app.current_user_id() and a.status in ('unfinished', 'awaiting_check')
    for update of a;
  if not found then
    return query select 'not_open'::text, null::public.proof_document_kind[], null::uuid, null::text, null::text, null::timestamptz;
    return;
  end if;
  if found_app.status = 'awaiting_check' then
    return query select 'already_sent'::text, null::public.proof_document_kind[], found_app.id, found_app.barangay, found_app.city, found_app.submitted_at;
    return;
  end if;

  if p_attested is distinct from true then
    return query select 'not_attested'::text, null::public.proof_document_kind[], null::uuid, null::text, null::text, null::timestamptz;
    return;
  end if;

  select array_agg(d.kind order by d.kind) into stale
    from public.application_documents d
    left join storage.objects o on o.bucket_id = 'proof-of-office' and o.name = d.storage_path
    where d.application_id = found_app.id
      and (o.id is null or o.created_at < now() - interval '23 hours');
  if stale is not null then
    return query select 'files_expired'::text, stale, null::uuid, null::text, null::text, null::timestamptz;
    return;
  end if;

  if not exists (select 1 from public.application_documents d where d.application_id = found_app.id and d.kind = 'id') then
    return query select 'id_missing'::text, null::public.proof_document_kind[], null::uuid, null::text, null::text, null::timestamptz;
    return;
  end if;

  update public.captain_applications
    set status = 'awaiting_check', submitted_at = now_sent, attested_at = now_sent
    where id = found_app.id;
  return query select 'sent'::text, null::public.proof_document_kind[], found_app.id, found_app.barangay, found_app.city, now_sent;
end
$$;
comment on function public.submit_captain_application(boolean) is
  'Join documents step (story 2.2): the applicant sends their application for checking (unfinished → awaiting_check). Refuses files older than 23 hours (the daily cleanup deletes at 24). Outcomes: sent, already_sent, not_open, not_attested, files_expired (+ kinds), id_missing. 42501 without a 2-step session.';
revoke all on function public.submit_captain_application(boolean) from public, anon, service_role;
grant execute on function public.submit_captain_application(boolean) to authenticated;
