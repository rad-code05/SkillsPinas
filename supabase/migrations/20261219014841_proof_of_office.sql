-- Slice 2.2.2 (story 2.2, #45): proof of office documents and the daily cleanup.
--
-- The captain uploads from the browser straight to the private bucket
-- `proof-of-office` through a signed upload URL that our server makes with the
-- captain's own session (Storage checks the INSERT policy below when the URL is
-- made). Files sit at `<application id>/<kind>-<random uuid>.<ext>`. After the
-- upload our server reads the first bytes, then records the file with
-- record_proof_document(); a file that isn't a real JPG, PNG or PDF is deleted
-- instead. The database can't read a file's bytes, so a captain who calls the
-- function directly could record a mislabelled file of their own: that only spoils
-- their own application, and the admin's screen (2.3) checks the bytes again.
--
-- Deleting files: only the Storage API can (a SQL delete on storage.objects is
-- refused, it would orphan the file). The daily job (.github/workflows/cleanup.yml,
-- decided 2026-12-19) calls cleanup_daily() for the paths, deletes them through the
-- Storage API with the secret key held in GitHub, then calls
-- forget_deleted_documents(). Both functions are for the service role only.

-- ── Bucket ────────────────────────────────────────────────────────────────────
-- Private; Storage itself refuses other types and files over 10 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proof-of-office', 'proof-of-office', false, 10485760, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ── Documents ─────────────────────────────────────────────────────────────────
create type public.proof_document_kind as enum ('id', 'oath', 'proclamation');

create table public.application_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.captain_applications (id) on delete cascade,
  kind public.proof_document_kind not null,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'application/pdf')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now(),
  unique (application_id, kind)
);
comment on table public.application_documents is
  'Proof of office files of a captain application (story 2.2): one per kind, the file in the private bucket proof-of-office. Written only by record_proof_document; the applicant reads their own rows with a 2-step session, admins read all.';

alter table public.application_documents enable row level security;
revoke all on public.application_documents from public, anon, authenticated, service_role;
grant select on public.application_documents to authenticated;

create policy "application_documents: own with 2-step, admins all" on public.application_documents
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

-- ── Upload reservations (the rate limit) ──────────────────────────────────────
-- Storage checks the INSERT policy only when a signed upload URL is made, and the
-- URL then works for 2 hours. So the limit sits at signing: our server reserves the
-- path first (reserve_proof_upload), and the INSERT policy accepts only a reserved
-- path. At most 15 reservations per application per hour (kickoff: one signed URL
-- per document slot at a time; 15 leaves room for retries on weak mobile data).
-- Rows go after a day (cleanup_daily).
create table app.proof_upload_reservations (
  path text primary key,
  application_id uuid not null references public.captain_applications (id) on delete cascade,
  reserved_at timestamptz not null default now()
);
create index proof_upload_reservations_app_idx on app.proof_upload_reservations (application_id, reserved_at);
alter table app.proof_upload_reservations enable row level security;
revoke all on app.proof_upload_reservations from public, anon, authenticated, service_role;

create function app.proof_path_reserved(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from app.proof_upload_reservations r
    where r.path = p_name and r.reserved_at > now() - interval '2 hours'
  )
$$;
revoke all on function app.proof_path_reserved(text) from public, anon, service_role;
grant execute on function app.proof_path_reserved(text) to authenticated;

-- ── Storage policies ──────────────────────────────────────────────────────────
-- The applicant's own folder, while the application is still unfinished, with an
-- active 2-step session; the path must have our exact shape. (Returned
-- applications re-upload in slice 2.2.3; admins read in 2.3.)
create function app.own_open_proof_path(p_name text)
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
          and a.status = 'unfinished'
      ),
    false
  )
$$;
revoke all on function app.own_open_proof_path(text) from public, anon, service_role;
grant execute on function app.own_open_proof_path(text) to authenticated;

-- No UPDATE policy: a stored file is never overwritten (a new upload gets a new name).
create policy "proof-of-office: applicant uploads to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'proof-of-office' and app.own_open_proof_path(name) and app.proof_path_reserved(name));
create policy "proof-of-office: applicant reads own files" on storage.objects
  for select to authenticated
  using (bucket_id = 'proof-of-office' and app.own_open_proof_path(name));
create policy "proof-of-office: applicant deletes own files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'proof-of-office' and app.own_open_proof_path(name));

-- ── Reserve an upload path ─────────────────────────────────────────────────────
-- Outcomes: reserved, rate_limited (15 in the last hour for this application),
-- not_open. 42501 without a 2-step session; 22023 for a path that isn't this
-- application's or this kind's.
create function public.reserve_proof_upload(p_kind public.proof_document_kind, p_path text)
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
    where a.user_id = app.current_user_id() and a.status = 'unfinished'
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
  'Join documents step (story 2.2): reserves an upload path before the server signs it (the INSERT policy accepts only reserved paths). Outcomes: reserved, rate_limited (15 per application per hour), not_open.';
revoke all on function public.reserve_proof_upload(public.proof_document_kind, text) from public, anon, service_role;
grant execute on function public.reserve_proof_upload(public.proof_document_kind, text) to authenticated;

-- ── Record a checked upload ───────────────────────────────────────────────────
-- Outcomes: recorded (previous_path = the file it replaces, for the caller to
-- delete, or null), not_open (no unfinished application of this account), missing
-- (no such file in the bucket). 42501 without a 2-step session; 22023 for a path
-- that isn't this application's or this kind's.
create function public.record_proof_document(p_kind public.proof_document_kind, p_path text)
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
    where a.user_id = app.current_user_id() and a.status = 'unfinished'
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
  -- The type Storage stored is the one the uploader sent: it must match the extension.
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
  'Join documents step (story 2.2): records an uploaded, byte-checked file for the caller''s unfinished application, one per kind. Outcomes: recorded (+ the replaced path), not_open, missing.';
revoke all on function public.record_proof_document(public.proof_document_kind, text) from public, anon, service_role;
grant execute on function public.record_proof_document(public.proof_document_kind, text) to authenticated;

-- ── Daily cleanup (service role only) ─────────────────────────────────────────
-- Deletes the join-code tries of past hours (a keyed IP hash is pseudonymous
-- personal data; the next code check deletes them too, but nobody may check for
-- weeks) and returns up to 1,000 paths to delete through the Storage API: files
-- more than 24 hours old that belong to an unfinished application, or that no
-- document row points to (an upload whose check never ran).
create function public.cleanup_daily()
returns table (path text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from app.join_code_tries t where t.hour < date_trunc('hour', now());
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
  'Daily job (slice 2.2.2): deletes past hours'' join-code tries and day-old upload reservations; returns up to 1,000 proof-of-office paths to delete (older than 24 hours and unfinished, or with no document row). Service role only.';

-- After the Storage API deleted the files: forget the rows whose file is gone.
create function public.forget_deleted_documents()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  gone integer;
begin
  delete from public.application_documents d
    where not exists (select 1 from storage.objects o where o.bucket_id = 'proof-of-office' and o.name = d.storage_path);
  get diagnostics gone = row_count;
  return gone;
end
$$;
comment on function public.forget_deleted_documents() is
  'Daily job (slice 2.2.2): deletes document rows whose file is no longer in the bucket. Service role only.';

revoke all on function public.cleanup_daily() from public, anon, authenticated;
revoke all on function public.forget_deleted_documents() from public, anon, authenticated;
grant execute on function public.cleanup_daily() to service_role;
grant execute on function public.forget_deleted_documents() to service_role;
