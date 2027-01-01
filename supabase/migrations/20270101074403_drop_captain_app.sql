-- Slice P.1.1 (docs/phases/phase-pivot.md section 5): the captain and mayor app's
-- database goes. The app stopped calling all of it in P.1.0 (deployed before this
-- migration runs). The old product is kept in the archive/barangay-v1 tag.
-- Order matters: storage policies first (they call app.own_open_proof_path), then
-- user_roles' scope (its partial indexes name the captain and mayor values), then
-- functions (some take the enums), tables, enums and the bucket; app_role last.

-- ── 0. The proof-of-office bucket must be empty ──────────────────────────────
-- Its files can only be deleted through the Storage API (docs/gotchas.md), which
-- the user did by hand before this ran. Stop here, changing nothing, if any is left:
-- deleting the rows by SQL would orphan the files in the bucket's storage.
do $$
begin
  if exists (select 1 from storage.objects where bucket_id = 'proof-of-office') then
    raise exception 'proof-of-office still holds files: delete them through the Storage API (dashboard) first'
      using errcode = '55000';
  end if;
  -- An unfinished multipart upload also holds the bucket (its foreign key would refuse
  -- the delete in step 7): say so here, with what to do.
  if exists (select 1 from storage.s3_multipart_uploads where bucket_id = 'proof-of-office') then
    raise exception 'proof-of-office has an unfinished multipart upload: abort it through the Storage API first'
      using errcode = '55000';
  end if;
end
$$;

-- ── 1. Storage policies of the bucket ────────────────────────────────────────
drop policy "proof-of-office: admins read" on storage.objects;
drop policy "proof-of-office: applicant deletes own files" on storage.objects;
drop policy "proof-of-office: applicant reads own files" on storage.objects;
drop policy "proof-of-office: applicant uploads to own folder" on storage.objects;

-- ── 2. user_roles: no more barangay or city scope ────────────────────────────
-- Only captains and mayors had a scope. Their rows are test data (no captain or
-- mayor was ever real): deleted here, before the check that allowed them goes.
delete from public.user_roles where role in ('captain', 'mayor');

drop index public.user_roles_one_captain_per_barangay;
drop index public.user_roles_one_mayor_per_city;
drop index public.user_roles_captain_of_one_barangay;
drop index public.user_roles_mayor_of_one_city;
alter table public.user_roles drop constraint user_roles_scope_check;
alter table public.user_roles drop constraint user_roles_user_role_scope_key;
-- Their indexes and foreign keys go with the columns.
alter table public.user_roles drop column barangay_id, drop column city_id;
-- Back to the baseline rule: one row per user and role.
alter table public.user_roles add constraint user_roles_user_id_role_key unique (user_id, role);

-- ── 3. The admin barangay list without the status ────────────────────────────
-- Same rules as before (20261228121106) minus p_status and the status column, which
-- app.barangay_status() derived from the captain tables.
drop function public.admin_list_barangays(integer, text, text, text, text);

create function public.admin_list_barangays(
  p_page integer default 1,
  p_province_code text default null,
  p_city_code text default null,
  p_search text default null
)
returns table (
  barangay_id uuid,
  barangay_name text,
  city_name text,
  province_name text,
  is_test boolean,
  total_count bigint
)
language plpgsql
stable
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
    select b.id, b.name, c.name, p.name, b.is_test, count(*) over ()
    from public.barangays b
    join public.cities c on c.id = b.city_id
    join public.provinces p on p.id = c.province_id
    where (p_province_code is null or p.psgc_code = p_province_code)
      and (p_city_code is null or c.psgc_code = p_city_code)
      -- Every word matches the barangay or its city or municipality.
      and not exists (
        select 1 from unnest(words) pat
        where not (b.search_name like pat escape '\' or c.search_name like pat escape '\'))
    -- Canvas order: barangay name (accent-insensitive, natural), then city; id keeps pages stable.
    order by b.search_name collate public.natural_sort, c.name collate public.natural_sort, b.id
    limit 50 offset (p_page - 1) * 50;
end
$$;

revoke all on function public.admin_list_barangays(integer, text, text, text) from public, anon;
grant execute on function public.admin_list_barangays(integer, text, text, text) to authenticated;

-- ── 4. Functions of the captain app ──────────────────────────────────────────
-- Their grants go with them. cleanup_daily() is recreated by the next migration,
-- which deletes old events instead (slice P.1.1, user 2027-01-01).
drop function public.admin_activate_barangay(uuid, date);
drop function public.admin_barangay_application(uuid);
drop function public.admin_create_captain_invite(uuid, text, text, text);
drop function public.admin_invite_barangays(text);
drop function public.admin_list_captain_invites(integer);
drop function public.admin_mark_captain_invite_sent(uuid);
drop function public.admin_resend_captain_invite(uuid);
drop function public.admin_revoke_captain_invite(uuid);
drop function public.begin_captain_join(text, text);
drop function public.check_captain_invite_code(text, text);
drop function public.claim_captain_invite(text);
drop function public.submit_captain_application(boolean);
drop function public.reserve_proof_upload(public.proof_document_kind, text);
drop function public.record_proof_document(public.proof_document_kind, text);
drop function public.forget_deleted_documents();
drop function public.cleanup_daily();
drop function app.barangay_status(uuid);
drop function app.claim_captain_invite_send();
drop function app.clean_invite_code(text);
drop function app.new_captain_invite_code();
drop function app.own_open_proof_path(text);
drop function app.proof_path_reserved(text);
drop function app.spend_join_code_try(text);

-- ── 5. Tables (their policies, triggers and grants go with them) ─────────────
-- Recreated for worker documents in P.3 (plan section 5). First: it points at
-- captain_applications.
drop table app.proof_upload_reservations;
drop table public.application_documents;
drop table public.captain_applications;
drop table app.join_tickets;
drop table app.join_code_tries;
drop table public.captain_invite_events;
drop table public.captain_invites;
-- Its only trigger was on captain_applications; P.3 brings it back if it needs it.
drop function app.touch_updated_at();

-- ── 6. Enums ─────────────────────────────────────────────────────────────────
drop type public.captain_application_status;
drop type public.captain_invite_action;
drop type public.captain_invite_status;
drop type public.proof_document_kind;

-- ── 7. The empty bucket ──────────────────────────────────────────────────────
-- Storage refuses SQL deletes unless this flag is set (the flag Storage itself
-- sets). Safe here: step 0 proved the bucket holds no file to orphan. A session
-- setting, reset at once (set local would do nothing outside a transaction).
set storage.allow_delete_query = 'true';
delete from storage.buckets where id = 'proof-of-office';
reset storage.allow_delete_query;

-- ── 8. app_role: user, worker, helpdesk, admin ───────────────────────────────
-- Postgres can't drop enum values: a new type, the rows mapped (resident → user;
-- captain and mayor rows were deleted in step 2), the old type dropped.
-- app.has_role() takes the type, so it is dropped and recreated around the change.
create type public.app_role_new as enum ('user', 'worker', 'helpdesk', 'admin');

drop function app.has_role(public.app_role);

alter table public.user_roles
  alter column role type public.app_role_new
  using (case role::text when 'resident' then 'user' else role::text end)::public.app_role_new;

drop type public.app_role;
alter type public.app_role_new rename to app_role;

create function app.has_role(wanted public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles r
    where r.user_id = app.current_user_id()
      and r.role = wanted
  )
$$;

-- Policies run it as the querying role (baseline grants).
revoke all on function app.has_role(public.app_role) from public, anon;
grant execute on function app.has_role(public.app_role) to authenticated;
