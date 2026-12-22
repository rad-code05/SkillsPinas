-- Slice 2.2.7 (#62): test places, so an admin can invite a test captain (and try the
-- check-and-activate of 2.3) without touching a real Surigao barangay.
--
-- Rules (decided by the user, 2026-12-22):
-- - Bukidnon and its region are real PSA PSGC places (3Q 2026 publication:
--   Region X 1000000000, Bukidnon 1001300000). None of Bukidnon's real
--   municipalities or barangays are loaded here.
-- - The municipality "Bagong Pag-asa-Test" and its barangay "Masagana-Test" are
--   invented. Their codes start with 99, which no PSGC code does (regions run 01-19),
--   so they never clash with real data and stand out at a glance.
-- - is_test marks invented places. A province counts as test while all its places
--   are test. Public pages (Phase 4) must leave is_test places out; the admin sees
--   them with a "Test" label. Removed at go-live: steps in docs/data/places.md.

-- ── The flag ──────────────────────────────────────────────────────────────────
alter table public.cities add column is_test boolean not null default false;
alter table public.barangays add column is_test boolean not null default false;
comment on column public.cities.is_test is 'Invented place for tests and demos (slice 2.2.7). Never shown on public pages; removed at go-live.';
comment on column public.barangays.is_test is 'Invented place for tests and demos (slice 2.2.7). Never shown on public pages; removed at go-live.';

-- ── The places ────────────────────────────────────────────────────────────────
-- Upserts by psgc_code, like the PSGC migrations.
insert into public.regions (psgc_code, name) values
  ('1000000000', 'Region X (Northern Mindanao)')
on conflict (psgc_code) do update set name = excluded.name;

insert into public.provinces (psgc_code, name, region_id)
select '1001300000', 'Bukidnon', r.id from public.regions r where r.psgc_code = '1000000000'
on conflict (psgc_code) do update set name = excluded.name, region_id = excluded.region_id;

insert into public.cities (psgc_code, name, kind, province_id, is_test)
select '9901301000', 'Bagong Pag-asa-Test', 'municipality', p.id, true
from public.provinces p where p.psgc_code = '1001300000'
on conflict (psgc_code) do update set name = excluded.name, kind = excluded.kind,
  province_id = excluded.province_id, is_test = excluded.is_test;

insert into public.barangays (psgc_code, name, city_id, is_test)
select '9901301001', 'Masagana-Test', c.id, true
from public.cities c where c.psgc_code = '9901301000'
on conflict (psgc_code) do update set name = excluded.name, city_id = excluded.city_id,
  is_test = excluded.is_test;

-- ── The admin's list and the invite picker say which places are test ──────────
-- Their result tables gain a column, so they are dropped and created again (same
-- bodies as before, plus is_test), with their grants.
drop function public.admin_list_barangays(integer, text, text, text);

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
    select b.id, b.name, c.name, p.name, b.is_test, count(*) over ()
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
  'Admin barangay list: 50 rows per page plus the total; is_test marks invented places. Raises 42501 unless app.is_admin().';
revoke all on function public.admin_list_barangays(integer, text, text, text) from public, anon;
grant execute on function public.admin_list_barangays(integer, text, text, text) to authenticated;

drop function public.admin_invite_barangays(text);

create function public.admin_invite_barangays(p_province_code text)
returns table (barangay_id uuid, barangay_name text, city_name text, state text, is_test boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
    select b.id, b.name, c.name,
      case
        when exists (select 1 from public.user_roles r where r.role = 'captain' and r.barangay_id = b.id) then 'has_captain'
        when exists (select 1 from public.captain_applications a where a.barangay_id = b.id
                     and a.status in ('unfinished', 'awaiting_check', 'returned')) then 'application_open'
        when exists (select 1 from public.captain_invites ci where ci.barangay_id = b.id
                     and ci.status = 'sent' and ci.expires_at > now()) then 'invite_sent'
        when exists (select 1 from public.captain_invites ci where ci.barangay_id = b.id
                     and ci.status = 'not_sent' and ci.expires_at > now()) then 'invite_not_sent'
        else 'no_captain'
      end,
      b.is_test
    from public.barangays b
    join public.cities c on c.id = b.city_id
    join public.provinces p on p.id = c.province_id
    where p.psgc_code = p_province_code
    order by b.search_name, c.name, b.id;
end
$$;

comment on function public.admin_invite_barangays(text) is
  'The invite picker: one province''s barangays with their captain state and is_test. Raises 42501 unless app.is_admin().';
revoke all on function public.admin_invite_barangays(text) from public, anon;
grant execute on function public.admin_invite_barangays(text) to authenticated;
