-- One captain per barangay and one mayor per city (decision 2026-12-14, CLAUDE.md),
-- and a person is captain of one barangay only, mayor of one city only (2026-12-16).
--
-- Partial unique indexes: they bind only the captain and mayor rows, so a role that
-- gains a scope later isn't caught by them by accident. An election hand-over stays
-- one transaction: remove (or move) the old official's row, then add the new one.
-- The plain user_roles_barangay_id_idx / user_roles_city_id_idx stay: the foreign-key
-- check on a barangay or city delete searches without "role = …" and can't use these.
create unique index user_roles_one_captain_per_barangay
  on public.user_roles (barangay_id) where role = 'captain';
create unique index user_roles_one_mayor_per_city
  on public.user_roles (city_id) where role = 'mayor';

create unique index user_roles_captain_of_one_barangay
  on public.user_roles (user_id) where role = 'captain';
create unique index user_roles_mayor_of_one_city
  on public.user_roles (user_id) where role = 'mayor';

comment on index public.user_roles_one_captain_per_barangay is 'A barangay has at most one captain.';
comment on index public.user_roles_one_mayor_per_city is 'A city or municipality has at most one mayor.';
comment on index public.user_roles_captain_of_one_barangay is 'A person is captain of at most one barangay.';
comment on index public.user_roles_mayor_of_one_city is 'A person is mayor of at most one city or municipality.';
