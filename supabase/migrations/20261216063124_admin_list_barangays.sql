-- Slice 1.6.0 (story 1.6, #15): the admin barangay list, one page of 50 plus the total.
--
-- Places are public, but this list is admin-only on purpose: Phase 2 adds admin-only
-- columns to it (barangay status, captain, invites). security invoker, so the
-- caller's own grants and RLS apply; app.is_admin() = admin role + verified second
-- factor + non-pending session (baseline migration).
--
-- Filters (slice 1.6.1): PSGC codes for province and city; p_search is folded by the
-- caller with toSearchName() (src/server/places/normalize.ts), the same rule as
-- search_name, and matched here as plain text (% _ \ escaped in this function, so no
-- caller can turn it into a pattern). At most 100 characters and page 100000.
-- A page past the end returns no rows (and so no total).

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
  if length(p_search) > 100 then
    raise exception 'search is longer than 100 characters' using errcode = '22023';
  end if;
  return query
    select b.id, b.name, c.name, p.name, count(*) over ()
    from public.barangays b
    join public.cities c on c.id = b.city_id
    join public.provinces p on p.id = c.province_id
    where (p_province_code is null or p.psgc_code = p_province_code)
      and (p_city_code is null or c.psgc_code = p_city_code)
      and (p_search is null
           or b.search_name like '%' || replace(replace(replace(p_search, '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\')
    -- Canvas order: barangay name (accent-insensitive), then city; id keeps pages stable.
    order by b.search_name, c.name, b.id
    limit 50 offset (p_page - 1) * 50;
end
$$;

comment on function public.admin_list_barangays(integer, text, text, text) is
  'Admin barangay list: 50 rows per page plus the total. Raises 42501 unless app.is_admin().';

-- New functions get no EXECUTE by default (baseline migration): signed-in users only.
revoke all on function public.admin_list_barangays(integer, text, text, text) from public, anon;
grant execute on function public.admin_list_barangays(integer, text, text, text) to authenticated;
