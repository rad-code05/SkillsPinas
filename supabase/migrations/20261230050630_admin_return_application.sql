-- Slice 2.3.3 (story 2.3, #46): the admin returns an application with reasons; the
-- captain uploads the named documents again and sends it again.
--
-- 1. application_returns: one row per return (reasons, the documents to send again,
--    the note, who and when, when it was sent again). A history, not columns the next
--    return overwrites (user, 2026-12-30).
-- 2. captain_applications.decision_emailed_at: when the captain's email about the
--    latest decision (activated or returned) went out. Null = not sent (yet): the
--    admin's screen offers "Send the email again" (the lost-answer case of 2.3.2's
--    review, and a failed return email). Rows activated before this slice stay null:
--    no hosted deploy could send email before 2026-12-30.
-- 3. public.admin_return_application(): admin only; awaiting_check → returned.
-- 4. Re-upload while returned: the Storage policy helper, reserve_proof_upload and
--    record_proof_document accept a returned application too. Its files are never in
--    the 24-hour cleanup (that one is for unfinished applications only).
-- 5. public.submit_captain_application() sends a returned application again once each
--    named document has a new file (outcome not_replaced otherwise).
-- 6. public.admin_mark_decision_emailed() and public.admin_decision_email(): the
--    server marks a sent email, and reads what "Send the email again" needs.
-- 7. public.admin_barangay_application() also returns the latest return and whether
--    the decision's email went out.

-- ── 1. Returns ────────────────────────────────────────────────────────────────
create table public.application_returns (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.captain_applications (id) on delete cascade,
  reasons text[] not null check (
    cardinality(reasons) between 1 and 3
    and reasons <@ array['name_mismatch', 'unreadable', 'other']::text[]),
  documents public.proof_document_kind[] not null check (cardinality(documents) between 1 and 3),
  note text check (note is null or (char_length(note) between 1 and 500)),
  returned_by uuid references public.users (id) on delete set null,
  returned_at timestamptz not null default now(),
  resent_at timestamptz,
  constraint application_returns_other_needs_note check (not ('other' = any (reasons)) or note is not null)
);
create index application_returns_application_idx on public.application_returns (application_id, returned_at desc);
create index application_returns_returned_by_idx on public.application_returns (returned_by);
comment on table public.application_returns is
  'Each time an admin returned a captain application (story 2.3, slice 2.3.3): reason codes (name_mismatch, unreadable, other; Other needs the note), the documents to send again, the note to the captain, who and when, and when the captain sent it again. Written only by admin_return_application and submit_captain_application; the applicant reads their own with a 2-step session, admins read all.';
comment on column public.application_returns.note is 'The admin''s note to the captain, shown on My application only (never in an email or a log).';

alter table public.application_returns enable row level security;
revoke all on public.application_returns from public, anon, authenticated, service_role;
grant select on public.application_returns to authenticated;

create policy "application_returns: own with 2-step, admins all" on public.application_returns
  for select to authenticated
  using (
    app.is_admin()
    or exists (
      select 1 from public.captain_applications a
      where a.id = application_id
        and a.user_id = app.current_user_id()
        and app.second_factor_verified()
        and app.session_active()
    )
  );

-- ── 2. The decision's email ───────────────────────────────────────────────────
alter table public.captain_applications add column decision_emailed_at timestamptz;
comment on column public.captain_applications.decision_emailed_at is
  'When the captain''s email about the latest decision (activated or returned) went out; null = not sent. Cleared by each new decision and by sending again.';

-- ── 3. Return ─────────────────────────────────────────────────────────────────
-- Outcomes:
--   returned     done; the row carries what the captain's email needs (no note)
--   not_found    no such application
--   wrong_state  not awaiting check (another admin decided first)
--   invalid      no reason, an unknown reason, no document, "other" without a note,
--                or a note over 500 characters
create function public.admin_return_application(
  p_application_id uuid,
  p_reasons text[],
  p_documents public.proof_document_kind[],
  p_note text
)
returns table (outcome text, full_name text, email text, language text, barangay_name text, city_name text, returned_at timestamptz, has_note boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  found_app record;
  admin_id uuid;
  clean_note text := nullif(btrim(p_note), '');
  reasons text[];
  docs public.proof_document_kind[];
  now_returned timestamptz := now();
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  admin_id := app.current_user_id();

  -- Each reason and document once, in a fixed order.
  select array_agg(distinct r order by r) into reasons from unnest(p_reasons) r where r is not null;
  select array_agg(distinct d order by d) into docs from unnest(p_documents) d where d is not null;
  if reasons is null or docs is null
     or not (reasons <@ array['name_mismatch', 'unreadable', 'other']::text[])
     or ('other' = any (reasons) and clean_note is null)
     or char_length(coalesce(clean_note, '')) > 500 then
    return query select 'invalid'::text, null::text, null::text, null::text, null::text, null::text, null::timestamptz, null::boolean;
    return;
  end if;

  select a.id, a.status, ci.full_name, ci.email, ci.language, b.name as barangay, c.name as city
    into found_app
    from public.captain_applications a
    join public.captain_invites ci on ci.id = a.invite_id
    join public.barangays b on b.id = a.barangay_id
    join public.cities c on c.id = b.city_id
    where a.id = p_application_id
    for update of a;
  if not found then
    return query select 'not_found'::text, null::text, null::text, null::text, null::text, null::text, null::timestamptz, null::boolean;
    return;
  end if;
  if found_app.status <> 'awaiting_check' then
    return query select 'wrong_state'::text, null::text, null::text, null::text, null::text, null::text, null::timestamptz, null::boolean;
    return;
  end if;

  update public.captain_applications
    set status = 'returned', decided_by = admin_id, decided_at = now_returned, decision_emailed_at = null
    where id = found_app.id;
  insert into public.application_returns (application_id, reasons, documents, note, returned_by, returned_at)
    values (found_app.id, reasons, docs, clean_note, admin_id, now_returned);

  return query select 'returned'::text, found_app.full_name, found_app.email, found_app.language, found_app.barangay, found_app.city, now_returned, clean_note is not null;
end
$$;
comment on function public.admin_return_application(uuid, text[], public.proof_document_kind[], text) is
  'Admin only (42501). Returns an application awaiting check to its captain: status returned, decided by and at, and a row in application_returns (reasons name_mismatch, unreadable, other; the documents to send again; the note, required for other, at most 500 characters). Outcomes: returned, not_found, wrong_state, invalid. Returns the captain''s name, email, language, barangay, city, the return time and whether there is a note, for the email (never the note itself).';
revoke all on function public.admin_return_application(uuid, text[], public.proof_document_kind[], text) from public, anon;
grant execute on function public.admin_return_application(uuid, text[], public.proof_document_kind[], text) to authenticated;

-- ── 4. Re-upload while returned ───────────────────────────────────────────────
create or replace function app.own_open_proof_path(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(id|oath|proclamation)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|pdf)$'
      and app.second_factor_verified()
      and app.session_active()
      and exists (
        select 1 from public.captain_applications a
        where a.id::text = split_part(p_name, '/', 1)
          and a.user_id = app.current_user_id()
          and a.status in ('unfinished', 'returned')
      ),
    false
  )
$$;
comment on function app.own_open_proof_path(text) is
  'Storage policies: a proof-of-office path of the caller''s own unfinished or returned application (slice 2.3.3), with an active 2-step session.';

create or replace function public.reserve_proof_upload(p_kind public.proof_document_kind, p_path text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  app_id uuid;
begin
  if not (app.second_factor_verified() and app.session_active()) then
    raise exception '2-step session required' using errcode = '42501';
  end if;
  select a.id into app_id from public.captain_applications a
    where a.user_id = app.current_user_id() and a.status in ('unfinished', 'returned')
    for update;
  if not found then
    return 'not_open';
  end if;
  if p_kind is null or p_path is null
     or split_part(p_path, '/', 1) <> app_id::text
     or not app.own_open_proof_path(p_path)
     or split_part(split_part(p_path, '/', 2), '-', 1) <> p_kind::text then
    raise exception 'path is not this application''s % file', p_kind using errcode = '22023';
  end if;
  if (select count(*) from app.proof_upload_reservations r
      where r.application_id = app_id and r.reserved_at > now() - interval '1 hour') >= 15 then
    return 'rate_limited';
  end if;
  insert into app.proof_upload_reservations (path, application_id) values (p_path, app_id);
  return 'reserved';
end
$$;
comment on function public.reserve_proof_upload(public.proof_document_kind, text) is
  'Join documents step (story 2.2) and the returned application''s re-upload (slice 2.3.3): reserves an upload path before the server signs it (the INSERT policy accepts only reserved paths). Outcomes: reserved, rate_limited (15 per application per hour), not_open.';

create or replace function public.record_proof_document(p_kind public.proof_document_kind, p_path text)
returns table (outcome text, previous_path text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  app_id uuid;
  obj record;
  old_path text;
begin
  if not (app.second_factor_verified() and app.session_active()) then
    raise exception '2-step session required' using errcode = '42501';
  end if;

  select a.id into app_id from public.captain_applications a
    where a.user_id = app.current_user_id() and a.status in ('unfinished', 'returned')
    for update;
  if not found then
    return query select 'not_open'::text, null::text;
    return;
  end if;

  if p_kind is null or p_path is null
     or split_part(p_path, '/', 1) <> app_id::text
     or not app.own_open_proof_path(p_path)
     or split_part(split_part(p_path, '/', 2), '-', 1) <> p_kind::text then
    raise exception 'path is not this application''s % file', p_kind using errcode = '22023';
  end if;

  select o.metadata ->> 'mimetype' as mime, (o.metadata ->> 'size')::bigint as size into obj
    from storage.objects o
    where o.bucket_id = 'proof-of-office' and o.name = p_path;
  if not found or obj.mime is null or obj.size is null then
    return query select 'missing'::text, null::text;
    return;
  end if;
  if obj.mime is distinct from
     ('{".jpg": "image/jpeg", ".png": "image/png", ".pdf": "application/pdf"}'::jsonb ->> right(p_path, 4)) then
    raise exception 'stored type doesn''t match the file name' using errcode = '22023';
  end if;

  select d.storage_path into old_path from public.application_documents d
    where d.application_id = app_id and d.kind = p_kind;

  insert into public.application_documents (application_id, kind, storage_path, mime_type, size_bytes)
    values (app_id, p_kind, p_path, obj.mime, obj.size)
    on conflict (application_id, kind) do update
      set storage_path = excluded.storage_path,
          mime_type = excluded.mime_type,
          size_bytes = excluded.size_bytes,
          created_at = now();

  return query select 'recorded'::text, nullif(old_path, p_path);
end
$$;
comment on function public.record_proof_document(public.proof_document_kind, text) is
  'Join documents step (story 2.2) and the returned application''s re-upload (slice 2.3.3): records an uploaded, byte-checked file for the caller''s unfinished or returned application, one per kind. Outcomes: recorded (+ the replaced path), not_open, missing.';

-- ── 5. Send (again) for checking ──────────────────────────────────────────────
-- Outcomes as before (sent, already_sent, not_open, not_attested, files_expired, id_missing)
-- plus not_replaced: a returned application whose named documents (kinds) have no new
-- file since the return. A returned application's files never expire (the cleanup
-- leaves them), so files_expired is for unfinished ones only.
create or replace function public.submit_captain_application(p_attested boolean)
returns table (outcome text, kinds public.proof_document_kind[], application_id uuid, barangay_name text, city_name text, sent_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  found_app record;
  last_return record;
  return_id uuid;
  stale public.proof_document_kind[];
  now_sent timestamptz := now();
begin
  if not (app.second_factor_verified() and app.session_active()) then
    raise exception '2-step session required' using errcode = '42501', hint = 'session_required';
  end if;

  select a.id, a.status, a.submitted_at, b.name as barangay, c.name as city into found_app
    from public.captain_applications a
    join public.barangays b on b.id = a.barangay_id
    join public.cities c on c.id = b.city_id
    where a.user_id = app.current_user_id() and a.status in ('unfinished', 'awaiting_check', 'returned')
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

  if found_app.status = 'unfinished' then
    select array_agg(d.kind order by d.kind) into stale
      from public.application_documents d
      left join storage.objects o on o.bucket_id = 'proof-of-office' and o.name = d.storage_path
      where d.application_id = found_app.id
        and (o.id is null or o.created_at < now() - interval '23 hours');
    if stale is not null then
      return query select 'files_expired'::text, stale, null::uuid, null::text, null::text, null::timestamptz;
      return;
    end if;
  else
    select r.id, r.documents, r.returned_at into last_return
      from public.application_returns r
      where r.application_id = found_app.id
      order by r.returned_at desc
      limit 1;
    if found then
      return_id := last_return.id;
      select array_agg(k order by k) into stale
        from unnest(last_return.documents) k
        where not exists (
          select 1 from public.application_documents d
          where d.application_id = found_app.id and d.kind = k and d.created_at > last_return.returned_at);
      if stale is not null then
        return query select 'not_replaced'::text, stale, null::uuid, null::text, null::text, null::timestamptz;
        return;
      end if;
    end if;
    -- A kept file deleted from Storage meanwhile (the applicant may delete their own
    -- files while the application is open): upload it again, too (2.3.3 review).
    select array_agg(d.kind order by d.kind) into stale
      from public.application_documents d
      left join storage.objects o on o.bucket_id = 'proof-of-office' and o.name = d.storage_path
      where d.application_id = found_app.id and o.id is null;
    if stale is not null then
      return query select 'not_replaced'::text, stale, null::uuid, null::text, null::text, null::timestamptz;
      return;
    end if;
  end if;

  if not exists (select 1 from public.application_documents d where d.application_id = found_app.id and d.kind = 'id') then
    return query select 'id_missing'::text, null::public.proof_document_kind[], null::uuid, null::text, null::text, null::timestamptz;
    return;
  end if;

  update public.captain_applications
    set status = 'awaiting_check', submitted_at = now_sent, attested_at = now_sent, decision_emailed_at = null
    where id = found_app.id;
  if return_id is not null then
    update public.application_returns set resent_at = now_sent where id = return_id;
  end if;
  return query select 'sent'::text, null::public.proof_document_kind[], found_app.id, found_app.barangay, found_app.city, now_sent;
end
$$;
comment on function public.submit_captain_application(boolean) is
  'The applicant sends their application for checking (unfinished or returned → awaiting_check; story 2.2, slice 2.3.3). Unfinished: refuses files older than 23 hours (the daily cleanup deletes at 24). Returned: each document named in the latest return needs a new file since the return. Outcomes: sent, already_sent, not_open, not_attested, files_expired (+ kinds), not_replaced (+ kinds), id_missing. 42501 without a 2-step session.';

-- ── 6. The decision's email: mark it sent, and read it for "Send the email again" ──
-- Marks the latest decision's email as sent, only while the application still has that
-- status (and, when given, that decision time): an email for an older decision never
-- marks a newer one. True when a row was marked.
create function public.admin_mark_decision_emailed(p_application_id uuid, p_status text, p_decided_at timestamptz default null)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  marked integer;
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('activated', 'returned') then
    raise exception 'status must be activated or returned' using errcode = '22023';
  end if;
  update public.captain_applications a
    set decision_emailed_at = now()
    where a.id = p_application_id
      and a.status::text = p_status
      and (p_decided_at is null or a.decided_at = p_decided_at);
  get diagnostics marked = row_count;
  return marked > 0;
end
$$;
comment on function public.admin_mark_decision_emailed(uuid, text, timestamptz) is
  'Admin only (42501). After the captain''s email about the decision went out: sets decision_emailed_at while the application still has that status (activated or returned; 22023 otherwise) and, when given, that decision time. True when a row was marked.';
revoke all on function public.admin_mark_decision_emailed(uuid, text, timestamptz) from public, anon;
grant execute on function public.admin_mark_decision_emailed(uuid, text, timestamptz) to authenticated;

-- What the captain's email about the latest decision needs (no row when the
-- application doesn't exist or isn't activated or returned). Never the note.
create function public.admin_decision_email(p_application_id uuid)
returns table (
  status text,
  full_name text,
  email text,
  language text,
  barangay_name text,
  city_name text,
  decided_at timestamptz,
  emailed_at timestamptz,
  reasons text[],
  documents public.proof_document_kind[],
  has_note boolean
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
  return query
    select a.status::text, ci.full_name, ci.email, ci.language, b.name, c.name, a.decided_at, a.decision_emailed_at, r.reasons, r.documents, r.note is not null
    from public.captain_applications a
    join public.captain_invites ci on ci.id = a.invite_id
    join public.barangays b on b.id = a.barangay_id
    join public.cities c on c.id = b.city_id
    left join lateral (
      select x.reasons, x.documents, x.note from public.application_returns x
      where x.application_id = a.id and a.status = 'returned'
      order by x.returned_at desc
      limit 1
    ) r on true
    where a.id = p_application_id and a.status in ('activated', 'returned') and a.decided_at is not null;
end
$$;
comment on function public.admin_decision_email(uuid) is
  'Admin only (42501). What the captain''s email about the latest decision needs, for "Send the email again" (slice 2.3.3): status (activated or returned), name, email, language, barangay, city, decision time, when it was emailed, and for a return its reasons, documents and whether it has a note (never the note itself). No row otherwise.';
revoke all on function public.admin_decision_email(uuid) from public, anon;
grant execute on function public.admin_decision_email(uuid) to authenticated;

-- ── 7. The application screen gains the return and the email state ───────────
drop function public.admin_barangay_application(uuid);
create function public.admin_barangay_application(p_barangay_id uuid)
returns table (
  barangay_id uuid,
  barangay_name text,
  city_name text,
  province_name text,
  is_test boolean,
  status text,
  application_id uuid,
  application_status text,
  full_name text,
  email text,
  attested_at timestamptz,
  submitted_at timestamptz,
  documents jsonb,
  dilg_confirmed_on date,
  decided_at timestamptz,
  decided_by_name text,
  decision_emailed_at timestamptz,
  return_reasons text[],
  return_documents text[],
  return_note text,
  returned_at timestamptz,
  returned_by_name text,
  resent_at timestamptz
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
  return query
    select b.id, b.name, c.name, p.name, b.is_test, app.barangay_status(b.id),
      a.id, a.status::text, ci.full_name, ci.email, a.attested_at, a.submitted_at,
      case when a.id is null then null else coalesce((
        select jsonb_agg(jsonb_build_object(
                 'kind', d.kind, 'mime_type', d.mime_type, 'size_bytes', d.size_bytes,
                 'storage_path', d.storage_path, 'created_at', d.created_at) order by d.kind)
        from public.application_documents d where d.application_id = a.id), '[]'::jsonb) end,
      a.dilg_confirmed_on, a.decided_at, u.display_name, a.decision_emailed_at,
      r.reasons, r.documents::text[], r.note, r.returned_at, ru.display_name, r.resent_at
    from public.barangays b
    join public.cities c on c.id = b.city_id
    join public.provinces p on p.id = c.province_id
    left join lateral (
      select x.* from public.captain_applications x
      where x.barangay_id = b.id and x.status <> 'unfinished'
      order by coalesce(x.submitted_at, x.created_at) desc, x.id
      limit 1
    ) a on true
    left join public.captain_invites ci on ci.id = a.invite_id
    left join public.users u on u.id = a.decided_by
    left join lateral (
      select y.* from public.application_returns y
      where y.application_id = a.id
      order by y.returned_at desc
      limit 1
    ) r on true
    left join public.users ru on ru.id = r.returned_by
    where b.id = p_barangay_id;
end
$$;
comment on function public.admin_barangay_application(uuid) is
  'Admin only (42501). One barangay (no row if unknown) with its derived status and its latest sent application: name and email from the invite, attestation and send times, documents as jsonb (kind, mime_type, size_bytes, storage_path, created_at; storage_path for the server only), the decision (DILG date, when, the deciding admin''s display name, when its email went out) and the latest return (reasons, documents, note, when, by whom, when sent again).';
revoke all on function public.admin_barangay_application(uuid) from public, anon;
grant execute on function public.admin_barangay_application(uuid) to authenticated;
