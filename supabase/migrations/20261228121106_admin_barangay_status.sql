-- Slice 2.3.0 (story 2.3, #46): the admin barangay list gets a status, a status
-- filter, search over the barangay and its city or municipality, and natural sort;
-- the sent-invites list says which invites are for test places.
--
-- Decisions (changes/feat-2.3.0-barangay-status.md, user 2026-12-28):
-- - The status is derived here, never stored, in this order:
--     activated      a captain holds the barangay, or an application was activated
--     awaiting_check an application waits for the admin's check
--     returned       an application was returned to the captain
--     invited        an unfinished application, or an open invite not yet expired
--     not_invited    anything else (shown "Not activated", as the canvas)
--   One open application per barangay (captain_applications_one_open_per_barangay),
--   so awaiting_check and returned never meet.
-- - Every typed word must match the barangay or its city ("san isidro claver").
-- - Numbered barangays sort naturally ("Barangay 2" before "Barangay 10").

-- ── Accent-free search form of city names (same rule as barangays.search_name) ─
alter table public.cities add column search_name text generated always as (lower(translate(name,
    'ÁÀÂÄÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑáàâäãéèêëíìîïóòôöõúùûüñ',
    'AAAAAEEEEIIIIOOOOOUUUUNaaaaaeeeeiiiiooooouuuun'))) stored;
comment on column public.cities.search_name is
  'Lowercase name without accents, for search. Same rule as barangays.search_name and src/lib/search-name.ts.';

-- ── Natural order: digits compare as numbers ──────────────────────────────────
-- ICU's numeric ordering (kn); deterministic, so ties still break byte-wise.
create collation public.natural_sort (provider = icu, locale = 'und-u-kn');
comment on collation public.natural_sort is
  'Natural order for place names: "Barangay 2" before "Barangay 10" (ICU numeric ordering). Slice 2.3.0.';

-- ── The admin barangay list ───────────────────────────────────────────────────
-- Its result table gains a column and it gains a parameter, so it is dropped and
-- created again, with its comment and grants.
drop function public.admin_list_barangays(integer, text, text, text);

create function public.admin_list_barangays(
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
        b.search_name, c.search_name as city_search,
        case
          when exists (select 1 from public.user_roles r where r.role = 'captain' and r.barangay_id = b.id)
            or exists (select 1 from public.captain_applications a where a.barangay_id = b.id and a.status = 'activated')
            then 'activated'
          when exists (select 1 from public.captain_applications a where a.barangay_id = b.id and a.status = 'awaiting_check')
            then 'awaiting_check'
          when exists (select 1 from public.captain_applications a where a.barangay_id = b.id and a.status = 'returned')
            then 'returned'
          when exists (select 1 from public.captain_applications a where a.barangay_id = b.id and a.status = 'unfinished')
            or exists (select 1 from public.captain_invites ci where ci.barangay_id = b.id
                       and ci.status in ('not_sent', 'sent') and ci.expires_at > now())
            then 'invited'
          else 'not_invited'
        end as status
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

comment on function public.admin_list_barangays(integer, text, text, text, text) is
  'Admin barangay list: 50 rows per page plus the total; is_test marks invented places; status is derived (not_invited, invited, awaiting_check, returned, activated). Every search word matches the barangay or its city. Raises 42501 unless app.is_admin(), 22023 for a bad page, search or status.';
revoke all on function public.admin_list_barangays(integer, text, text, text, text) from public, anon;
grant execute on function public.admin_list_barangays(integer, text, text, text, text) to authenticated;

-- ── The sent-invites list says which invites are for test places ──────────────
drop function public.admin_list_captain_invites(integer);

create function public.admin_list_captain_invites(p_page integer default 1)
returns table (
  invite_id uuid,
  full_name text,
  email text,
  barangay_name text,
  city_name text,
  is_test boolean,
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
    select ci.id, ci.full_name, ci.email, b.name, c.name, b.is_test,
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
  'Admin only (42501). Sent invites, 25 per page, newest first, with the total; status expired is derived from expires_at; is_test marks invites to test places.';
revoke all on function public.admin_list_captain_invites(integer) from public, anon;
grant execute on function public.admin_list_captain_invites(integer) to authenticated;
