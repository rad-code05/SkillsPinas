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

## Test places (slice 2.2.7)

For demos and tests, so an admin can invite a test captain (and try 2.3's check-and-activate) without touching a real barangay. Migration `supabase/migrations/20261222121633_test_places.sql`, pinned in `supabase/tests/test_places.test.sql`.

| Level | Row | Code | `is_test` |
|---|---|---|---|
| Region | Region X (Northern Mindanao) | `1000000000` (real PSGC) | (no column) |
| Province | Bukidnon | `1001300000` (real PSGC) | (no column) |
| Municipality | Bagong Pag-asa-Test | `9901301000` (invented) | true |
| Barangay | Masagana-Test | `9901301001` (invented) | true |

- Invented places have a `-Test` name and a code starting with `99`: no PSGC code does (regions run 01-19), so they never clash with real data. None of Bukidnon's 464 real barangays are loaded.
- `cities.is_test` and `barangays.is_test` mark them. A province counts as test while all its places are (Bukidnon, for now): the invite form's default province is the first, by name, with a real (not test) city.
- The admin sees them with a "Test" label (barangay list, invite picker).
- **Phase 4 rule: every public query filters `is_test`** (`where not b.is_test`, and `not c.is_test` for cities): test places never appear on public pages, in search or in counts. Each Phase 4 story that reads places has it as an acceptance criterion, with a pgTAP or e2e test.
- The local e2e uses Masagana-Test (`e2e/admin-invites.spec.ts`, phone 360): it deletes any invite to it first, including one made there by hand on the local stack.

### Removing them at go-live

By a migration (never by hand in the dashboard), in this order, because the foreign keys refuse a place, invite or application that something still points at. Step 1's files and step 4's Clerk accounts are outside the database: a small script through the Storage API and Clerk's Backend API, run before the migration (a SQL delete on `storage.objects` would leave the files behind).

1. The test captains' documents: the files in Storage first (the `proof-of-office` bucket, by `application_documents.storage_path`), then the rows of `application_documents` and `app.proof_upload_reservations` (both also go with their application, `on delete cascade`).
2. The test applications (`captain_applications` whose barangay `is_test`).
3. The test invites: `app.join_tickets` (cascade), `captain_invite_events`, then `captain_invites` whose barangay `is_test`.
4. Roles tied to test places (`user_roles` with a test `barangay_id` or `city_id`), and the test captains' accounts in Clerk and `users`.
5. The places: `barangays` where `is_test`, then `cities` where `is_test`; then Bukidnon and Region X only if no real place of theirs is loaded by then.
6. A check at the end of the migration that no `is_test` row is left, and the pgTAP counts updated.

## Terms of use

From the workbook's Metadata sheet: access constraints **none**; use constraint **"Acknowledgement of the Philippine Statistics Authority (PSA) as the source"**; distributed without warranty, and PSA is not liable for damages from its use.

So every public screen that shows place names must credit the source, e.g. "Places: Philippine Statistics Authority (PSGC)". This becomes an acceptance criterion in Phase 4 (public discovery), when places first appear publicly. The admin barangay list (story 1.6) is not public.

## Rules applied

- Names are kept exactly as published (accents and `ñ` included, e.g. `Osmeña`, `Santo Niño`; official forms like "City of Surigao"). The only change: leading and trailing spaces are trimmed (42 of the loaded Surigao del Norte rows have a stray trailing space, all marked "Pob." or "Capital"; 2,854 across the whole file). The script stops on a double or unusual space inside a name, because the database search rule doesn't fold those.
- `barangays.search_name` and `cities.search_name` (slice 2.3.0) are the lowercase name without accents, for search; `src/lib/search-name.ts` applies the same rule to the search text. The admin list matches every typed word against the barangay or its city or municipality, and sorts with the ICU collation `public.natural_sort` ("Barangay 2" before "Barangay 10").
- Only regions, provinces, cities/municipalities and barangays. Districts and sub-municipalities (Manila) make the script stop until we decide how to handle them.
- No coordinates yet (kickoff decision): they come with the first map.

## Refreshing (new quarterly publication) or adding a province

PSA's site blocks automated downloads (Cloudflare check), so the file is downloaded by hand.

1. Download the new datafile from the PSGC page into `scripts/psgc/source/` (git-ignored; the file is not committed, its SHA-256 is recorded instead).
2. `npx supabase migration new places_<province>` and then
   `python -I scripts/psgc/psgc_to_migration.py scripts/psgc/source/<file>.xlsx <10-digit province code> supabase/migrations/<new file>.sql`
3. The migration upserts by `psgc_code`, so renamed places update in place. A place PSA **re-codes, merges or removes** is not deleted automatically: the migration ends with a check that **fails** if the database still has a place of that province the publication no longer lists. Handle those by hand in an earlier migration of the same PR (check who references them first, e.g. a captain's `user_roles` row).
4. Update the table above, the expected counts in `supabase/tests/places.test.sql`, and the CHANGELOG.
