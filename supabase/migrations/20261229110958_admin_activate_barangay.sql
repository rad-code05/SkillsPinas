-- Slice 2.3.2 (story 2.3, #46): the admin activates a barangay.
--
-- 1. captain_applications records the decision: the date DILG confirmed the office,
--    the admin who decided and when (Return and Reject, 2.3.3 and 2.3.4, use the
--    same two columns).
-- 2. public.admin_activate_barangay(): admin only; an application awaiting check
--    becomes activated and its applicant gets the captain role for the barangay.
--    The role's granted_at is the captain's term start (decision 2026-12-29: the
--    term starts on the activation day; slice 2.4 adds the election term).
-- 3. public.admin_barangay_application() also returns the activation record.

-- ── 1. The decision on an application ────────────────────────────────────────
alter table public.captain_applications
  add column dilg_confirmed_on date,
  add column decided_by uuid references public.users (id) on delete set null,
  add column decided_at timestamptz,
  -- decided_by isn't required: it becomes null when that admin's account is deleted.
  add constraint captain_applications_activated_record check (
    status <> 'activated' or (dilg_confirmed_on is not null and decided_at is not null));
create index captain_applications_decided_by_idx on public.captain_applications (decided_by);
comment on column public.captain_applications.dilg_confirmed_on is
  'The date the admin confirmed with DILG that the applicant holds the office (ticked at Activate).';
comment on column public.captain_applications.decided_by is 'The admin who activated, returned or rejected the application (latest decision).';
comment on column public.captain_applications.decided_at is 'When the admin activated, returned or rejected the application (latest decision).';

-- ── 2. Activate ───────────────────────────────────────────────────────────────
-- Outcomes:
--   activated     done; the row carries what the captain's email needs
--   not_found     no such application
--   wrong_state   not awaiting check (already activated, returned, rejected, unfinished)
--   bad_date      the DILG date is missing, in the future or more than 60 days ago
--                 (Philippine time; user, 2026-12-29)
--   captain_taken the barangay already has a captain, or the applicant is captain elsewhere
-- Security definer: applications and roles have no direct writes; the admin check
-- comes first.
create function public.admin_activate_barangay(p_application_id uuid, p_dilg_confirmed_on date)
returns table (outcome text, full_name text, email text, language text, barangay_name text, city_name text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Manila')::date;
  found_app record;
  admin_id uuid;
  violated text;
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  admin_id := app.current_user_id();

  select a.id, a.status, a.user_id, a.barangay_id, ci.full_name, ci.email, ci.language, b.name as barangay, c.name as city
    into found_app
    from public.captain_applications a
    join public.captain_invites ci on ci.id = a.invite_id
    join public.barangays b on b.id = a.barangay_id
    join public.cities c on c.id = b.city_id
    where a.id = p_application_id
    for update of a;
  if not found then
    return query select 'not_found'::text, null::text, null::text, null::text, null::text, null::text;
    return;
  end if;
  if found_app.status <> 'awaiting_check' then
    return query select 'wrong_state'::text, null::text, null::text, null::text, null::text, null::text;
    return;
  end if;
  if p_dilg_confirmed_on is null or p_dilg_confirmed_on > today or p_dilg_confirmed_on < today - 60 then
    return query select 'bad_date'::text, null::text, null::text, null::text, null::text, null::text;
    return;
  end if;

  begin
    update public.captain_applications
      set status = 'activated', dilg_confirmed_on = p_dilg_confirmed_on, decided_by = admin_id, decided_at = now()
      where id = found_app.id;
    insert into public.user_roles (user_id, role, barangay_id, granted_by)
      values (found_app.user_id, 'captain', found_app.barangay_id, admin_id);
  exception when unique_violation then
    -- The update is undone with it. Only "this barangay has a captain" is an answer for
    -- the admin; any other duplicate (the applicant already captain elsewhere, which no
    -- step allows today) is an error, not a wrong reason.
    get stacked diagnostics violated = constraint_name;
    if violated <> 'user_roles_one_captain_per_barangay' then
      raise;
    end if;
    return query select 'captain_taken'::text, null::text, null::text, null::text, null::text, null::text;
    return;
  end;

  return query select 'activated'::text, found_app.full_name, found_app.email, found_app.language, found_app.barangay, found_app.city;
end
$$;
comment on function public.admin_activate_barangay(uuid, date) is
  'Admin only (42501). Activates an application awaiting check: status activated, DILG date, decided by and at; the applicant becomes captain of the barangay (user_roles.granted_at = term start). Outcomes: activated, not_found, wrong_state, bad_date (future, older than 60 days or missing; Philippine date), captain_taken. Returns the captain''s name, email, language, barangay and city for the email.';
revoke all on function public.admin_activate_barangay(uuid, date) from public, anon;
grant execute on function public.admin_activate_barangay(uuid, date) to authenticated;

-- ── 3. The application screen gains the activation record ────────────────────
-- The result table changes, so drop and create (comment and grants set again).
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
  decided_by_name text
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
      a.dilg_confirmed_on, a.decided_at, u.display_name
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
    where b.id = p_barangay_id;
end
$$;
comment on function public.admin_barangay_application(uuid) is
  'Admin only (42501). One barangay (no row if unknown) with its derived status and its latest sent application: name and email from the invite, attestation and send times, documents as jsonb (kind, mime_type, size_bytes, storage_path, created_at; storage_path for the server only), and the decision: DILG date, when, and the deciding admin''s display name.';
revoke all on function public.admin_barangay_application(uuid) from public, anon;
grant execute on function public.admin_barangay_application(uuid) to authenticated;
