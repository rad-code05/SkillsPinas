# Places data (PSA PSGC)

Where the region, province, city/municipality and barangay lists come from, and how to refresh them.

## Source

| | |
|---|---|
| Publisher | Philippine Statistics Authority (PSA), Philippine Standard Geographic Code (PSGC) |
| Page | https://psa.gov.ph/classification/psgc |
| File | `PSGC-3Q-2026-Publication-Datafile.xlsx` (Third Quarter 2026, released 12 October 2026) |
| Publication date | 30 September 2026 |
| SHA-256 | `8aad47f84e4f6317dc4222b9fe35d36b5d71f2b74ad8f0c7622289c131dc9a59` |
| Migration | `supabase/migrations/20261210101319_places_surigao_del_norte.sql` |

## What is loaded

All of Surigao del Norte (PSGC `1606700000`) and its region:

| Level | Rows |
|---|---|
| Region | 1 (Region XIII (Caraga), `1600000000`) |
| Province | 1 (Surigao del Norte) |
| City | 1 (City of Surigao, `1606724000`) |
| Municipalities | 20 |
| Barangays | 335 |

The counts match the workbook's own "Prov Sum" sheet and are pinned in `supabase/tests/places.test.sql`.

## Terms of use

From the workbook's Metadata sheet: access constraints **none**; use constraint **"Acknowledgement of the Philippine Statistics Authority (PSA) as the source"**; distributed without warranty, and PSA is not liable for damages from its use.

So every public screen that shows place names must credit the source, e.g. "Places: Philippine Statistics Authority (PSGC)". This becomes an acceptance criterion in Phase 4 (public discovery), when places first appear publicly. The admin barangay list (story 1.6) is not public.

## Rules applied

- Names are kept exactly as published (accents and `ñ` included, e.g. `Osmeña`, `Santo Niño`; official forms like "City of Surigao"). The only change: leading and trailing spaces are trimmed (42 of the loaded Surigao del Norte rows have a stray trailing space, all marked "Pob." or "Capital"; 2,854 across the whole file). The script stops on a double or unusual space inside a name, because the database search rule doesn't fold those.
- `barangays.search_name` is the lowercase name without accents, for search; `src/server/places/normalize.ts` applies the same rule to the search text.
- Only regions, provinces, cities/municipalities and barangays. Districts and sub-municipalities (Manila) make the script stop until we decide how to handle them.
- No coordinates yet (kickoff decision): they come with the first map.

## Refreshing (new quarterly publication) or adding a province

PSA's site blocks automated downloads (Cloudflare check), so the file is downloaded by hand.

1. Download the new datafile from the PSGC page into `scripts/psgc/source/` (git-ignored; the file is not committed, its SHA-256 is recorded instead).
2. `npx supabase migration new places_<province>` and then
   `python -I scripts/psgc/psgc_to_migration.py scripts/psgc/source/<file>.xlsx <10-digit province code> supabase/migrations/<new file>.sql`
3. The migration upserts by `psgc_code`, so renamed places update in place. A place PSA **re-codes, merges or removes** is not deleted automatically: the migration ends with a check that **fails** if the database still has a place of that province the publication no longer lists. Handle those by hand in an earlier migration of the same PR (check who references them first, e.g. a captain's `user_roles` row).
4. Update the table above, the expected counts in `supabase/tests/places.test.sql`, and the CHANGELOG.
