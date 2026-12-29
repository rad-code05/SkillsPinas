-- Slice 2.3.1 (story 2.3, #46): the admin's application screen, read only.
--
-- 1. app.barangay_status(): the one rule for a barangay's status (slice 2.3.0 had it
--    inside admin_list_barangays); the list and the application screen both use it.
-- 2. Admins read proof-of-office files (Storage SELECT): our server reads a file with
--    the admin's own session through a 5-minute signed URL, checks its first bytes and
--    serves it with the checked type (decision 2026-12-29: files go through our server,
--    the browser never gets a Storage link).
-- 3. public.admin_barangay_application(): one barangay with its status and its latest
--    sent application (name and email from the invite, attestation time, documents).

-- ── 1. A barangay's status ────────────────────────────────────────────────────
-- Security invoker: callers are admins (RLS lets them read every row these checks touch).
create function app.barangay_status(p_barangay_id uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when exists (select 1 from public.user_roles r where r.role = 'captain' and r.barangay_id = p_barangay_id)
      or exists (select 1 from public.captain_applications a where a.barangay_id = p_barangay_id and a.status = 'activated')
      then 'activated'
    when exists (select 1 from public.captain_applications a where a.barangay_id = p_barangay_id and a.status = 'awaiting_check')
      then 'awaiting_check'
    when exists (select 1 from public.captain_applications a where a.barangay_id = p_barangay_id and a.status = 'returned')
      then 'returned'
    when exists (select 1 from public.captain_applications a where a.barangay_id = p_barangay_id and a.status = 'unfinished')
      or exists (select 1 from public.captain_invites ci where ci.barangay_id = p_barangay_id
                 and ci.status in ('not_sent', 'sent') and ci.expires_at > now())
      then 'invited'
    else 'not_invited'
  end
$$;
comment on function app.barangay_status(uuid) is
  'A barangay''s status for the admin (story 2.3): not_invited, invited, awaiting_check, returned, activated. Same list as src/lib/barangay-status.ts. Meant for admins: it reads with the caller''s rights.';
revoke all on function app.barangay_status(uuid) from public, anon;
grant execute on function app.barangay_status(uuid) to authenticated;

-- Same signature and result table: create or replace keeps its comment and grants.
create or replace function public.admin_list_barangays(
  p_page integer default 1,
  p_province_code text default null,
  p_city_code text default null,
  p_search text default null,
  p_status text default null
)
returns table (
  barangay_id uuid,
  barangay_name text,
  city_name text,
  province_name text,
  is_test boolean,
  status text,
  total_count bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  words text[];
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_page is null or p_page < 1 or p_page > 100000 then
    raise exception 'page must be from 1 to 100000' using errcode = '22023';
  end if;
  if length(p_search) > 100 then
    raise exception 'search is longer than 100 characters' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('not_invited', 'invited', 'awaiting_check', 'returned', 'activated') then
    raise exception 'unknown status' using errcode = '22023';
  end if;
  -- The words of the search, folded like search_name (the service folds too; this keeps
  -- a direct call, e.g. a future /api/v1, right) and each escaped for LIKE (% _ \ are
  -- plain text).
  select coalesce(array_agg('%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%'), '{}')
    into words
    from regexp_split_to_table(lower(translate(coalesce(p_search, ''),
      'ÁÀÂÄÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑáàâäãéèêëíìîïóòôöõúùûüñ',
      'AAAAAEEEEIIIIOOOOOUUUUNaaaaaeeeeiiiiooooouuuun')), '\s+') w
    where w <> '';

  return query
    with listed as (
      select b.id, b.name as barangay, c.name as city, p.name as province, b.is_test,
        b.search_name, app.barangay_status(b.id) as status
      from public.barangays b
      join public.cities c on c.id = b.city_id
      join public.provinces p on p.id = c.province_id
      where (p_province_code is null or p.psgc_code = p_province_code)
        and (p_city_code is null or c.psgc_code = p_city_code)
        -- Every word matches the barangay or its city or municipality.
        and not exists (
          select 1 from unnest(words) pat
          where not (b.search_name like pat escape '\' or c.search_name like pat escape '\'))
    )
    select l.id, l.barangay, l.city, l.province, l.is_test, l.status, count(*) over ()
    from listed l
    where p_status is null or l.status = p_status
    -- Canvas order: barangay name (accent-insensitive, natural), then city; id keeps pages stable.
    order by l.search_name collate public.natural_sort, l.city collate public.natural_sort, l.id
    limit 50 offset (p_page - 1) * 50;
end
$$;

-- ── 2. Admins read the proof files ────────────────────────────────────────────
create policy "proof-of-office: admins read" on storage.objects
  for select to authenticated
  using (bucket_id = 'proof-of-office' and app.is_admin());

-- ── 3. One barangay and its application ───────────────────────────────────────
-- No row for an unknown barangay. The application is the latest one the captain sent
-- (an unfinished one isn't the admin's to see yet); its columns are null without one.
-- documents: [{kind, mime_type, size_bytes, storage_path, created_at}], in the join's
-- order (id, oath, proclamation); storage_path is for our server only.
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
  documents jsonb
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
        from public.application_documents d where d.application_id = a.id), '[]'::jsonb) end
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
    where b.id = p_barangay_id;
end
$$;
comment on function public.admin_barangay_application(uuid) is
  'Admin only (42501). One barangay (no row if unknown) with its derived status and its latest sent application: name and email from the invite, attestation and send times, documents as jsonb (kind, mime_type, size_bytes, storage_path, created_at; storage_path for the server only).';
revoke all on function public.admin_barangay_application(uuid) from public, anon;
grant execute on function public.admin_barangay_application(uuid) to authenticated;
