# Handoff — 2026-12-16 (session 11 → 12)

Start of next session: read CLAUDE.md (rules, decisions log, open questions, Commands), then this file. Story 1.6 criteria: `gh issue view 15` and [docs/phases/phase-1-stories.md](docs/phases/phase-1-stories.md) §1.6. Account values: [docs/setup/accounts.md](docs/setup/accounts.md).

## State at the end of this session
- **PR #33** (Dependabot minor/patch bumps) is squash-merged.
  - It was blocked only because it was behind `main`; `@dependabot rebase` fixed it.
- **PR #34** `chore/one-captain-per-barangay` is **open, all 6 checks green, waiting for the user's squash-merge**.
  - It is not a story slice: no "Closes" (`closingIssuesReferences` is empty).
  - It carries this handoff too, so its CI re-runs after this commit (~15 min). Merge once it is green again.
  - What it does:
    - Migration [20261216045652_one_captain_per_barangay.sql](supabase/migrations/20261216045652_one_captain_per_barangay.sql) adds 4 partial unique indexes on `user_roles`: one captain per barangay, one mayor per city, a person is captain of one barangay only, a person is mayor of one city only.
    - pgTAP [user_roles_officials.test.sql](supabase/tests/user_roles_officials.test.sql) has 16 tests, including the election hand-over (delete, then insert, in one transaction).
    - One test in `places.test.sql` flipped: a second barangay for the same captain is now refused.
    - CLAUDE.md: decisions 2026-12-14 and 2026-12-16, the Commands note on the hosted dry-run, and a new open question on the election hand-over.
    - CHANGELOG line.
  - Checks:
    - local: `db reset` + `test db` 96 pass; `npm run check` 199 pass; audit 0;
    - generated types: unchanged;
    - reviewer: all findings fixed.
  - After merge, `db-deploy.yml` applies the migration to skillspinas-dev. Check that job's log.
- **Local:** Docker and the local Supabase stack are running (the stack was reset to migrations, so the old local admin/resident rows are gone).
- **Canvas** is at version **`1797399958-fbb4`**. This session published two versions:
  - **`1797398978-6186`: story 1.6 design (approved by the user: "go for recommendation").**
    - `AdminBar` gained a `phase` prop (`all` / `1`) and `active` values `barangays` and `none`. Phase 1 shows only Barangays, EN/TL/CEB and Sign out; its home link goes to AdminHome.
    - New `AdminHome` + `m-AdminHome`: console card, Barangays card, "Coming next".
    - New `AdminBarangayList` + `m-AdminBarangayList`:
      - the real 335 Surigao del Norte barangays;
      - Province, then City filters (City disabled until a province is chosen), plus accent-insensitive search and Clear filters;
      - "Showing 1–50 of 335 barangays";
      - a table on desktop and cards on phones, with "Page X of Y" on phones and a pager with an ellipsis;
      - `view` prop `list` / `empty` / `error`;
      - PSA source line.
  - **`1797399958-fbb4`: the missing pages and a clickable tour** (user: "make sure the canvas works with its proper links").
    - New pages: `Tour` (start here: role cards with links through each flow), `About`, `Privacy` (DPA draft with placeholders), `Terms` (draft), `Helpdesk`, `AdminOfficials`, `MayorPageEdit`, `JoinCityEditor`.
      - `AdminOfficials`: replace a captain or mayor after an election, kagawads/councilors, edit on behalf, past officials.
      - `MayorPageEdit`: `as` = office / admin / helpdesk; picture slots with consent.
      - `JoinCityEditor`: the mayor's office editor joins in 4 steps.
    - Shared components `PublicBar` and `PublicFooter`.
    - Phone frames for all 8 pages.
    - `Main` links fixed: Log in, Register → JoinWorker, footer links.
    - `MayorPage` gained "Vice mayor and councilors" and an "edit this page" link.
    - `AdminBar` gained a "Pages & officials" tab.
    - Layout: new row at y=33250, components at y=35670, phones at y=36190.
    - Link audit: no link points to a missing page.
      - Dead buttons kept: Messages (Confirm booking, Mark job done, Report a problem), Settings (Change photo, Save changes, Change password), "Save draft" (PostIssue, Register), "Save to my list" (Profile), "+ Invite an official" (BarangaySetup), "Use my location" (GetHelp).
      - Wiring them is offered, not requested.
  - The generator is `C:\Users\admdxblocal\AppData\Local\Temp\claude\s\530379371424\scratchpad\gen_pages.py` (scratch, may be gone). The canvas is the source of truth now.

## Plan approved this session (save it in a docs PR; not yet written to the repo)
- **Scope changes:**
  - **Officials:**
    - The admin replaces a captain or mayor at once after an election (every 3 years).
    - The admin edits the kagawads on a barangay page, and the vice mayor and councilors on the mayor page.
    - Kagawads and councilors are **content, not accounts**.
  - **Captain** approves or returns workers and updates barangay projects.
  - **Mayor's office editor:** a new role, one city only. They update the mayor page, or the admin does it on their behalf. The mayor page and its editor move from Phase 7 to before the MVP.
  - **Helpdesk:** edits barangay and mayor pages in all cities. Last phase, after the pilot.
  - **Officials' photos:**
    - consent required;
    - location data (EXIF) stripped, resized;
    - public on the pages.
  - **Worker:** registered under one barangay in one city only (a DB rule in Phase 3).
  - **New public pages per phase:** About, Privacy, Terms, Tour.
- **Timeline** (forecast, about 1.5 slices per working day; the user takes some days off, dates to be confirmed):

  | Dates | Work |
  |---|---|
  | Dec 17–21 | Finish Phase 1: #34 merge, 1.6.0, 1.6.1, demo + sign-off |
  | Dec 21 | Phase 2 kickoff (rule 7a) |
  | Dec 22 – Jan 6 | Phase 2 captain & officials (~11 slices) |
  | Jan 7–14 | Phase 3 worker (~9) |
  | Jan 15–20 | Phase 4 public (~5) |
  | Jan 20–22 | Mayor page + mayor's office editor (~4) |
  | Jan 25–27 | 5a resident: find and contact (~5) |
  | Jan 28–29 | Demo readiness. **MVP / presentation: Jan 29, 2027** (earlier if possible) |
  | Feb–Mar | Remaining phases (~40 slices); complete package about mid-March |
  | After pilot | Helpdesk |

  - Phase 2 stories: 2.1 invite captain, 2.2 captain joins, 2.3 activate or return, 2.4 replace officials, 2.5 barangay page setup (kagawads, projects, photos).
  - Cut order if the date moves earlier: first 5a, then the mayor's office editor role.
- **Docs PR content:**
  - `docs/roadmap.md`: the plan and timeline above;
  - CLAUDE.md:
    - Roadmap table: the mayor page moves earlier; helpdesk as the last phase;
    - Architecture rules, roles: add `city_editor` (name to agree) and `helpdesk`;
    - Decisions: the lines above;
  - CHANGELOG line.
  - Ask whether it rides in 1.6.0 or goes in its own PR (recommended: its own small PR, today, so the plan is on `main`).

## Next
1. **Merge #34** (the user), then check the `db-deploy.yml` run on `main` applied the migration.
2. **Docs PR** with the approved plan (above).
3. **Slice 1.6.0** (approved). Branch `feat/1.6.0-admin-barangay-list` from `main` after #34.
   - **Context7 first:**
     - Next.js 16 `searchParams` with Cache Components (a dynamic part inside a static shell, as on the admin pages);
     - Supabase `rpc()` from supabase-js 2.120, and Postgres functions with RLS (security invoker);
     - zod 4 for the page parameter.
   - **Migration:** `admin_list_barangays(p_province text, p_city text, p_search text, p_page int)`.
     - Security invoker; raises `42501` unless `app.is_admin()`.
     - 50 rows per page plus the total count (e.g. `count(*) over ()`).
     - Accent-insensitive search on `search_name`. Name and city, ordered by city, then name.
     - `grant execute ... to authenticated`: functions get no execute rights by default, see the 2026-12-10 decision.
     - In 1.6.0 the UI passes only the page; the filter arguments are there for 1.6.1.
   - **pgTAP:**
     - an admin gets 335 rows total, 50 on page 1;
     - a captain or resident and `anon` are refused;
     - pending or no-`fva` sessions are refused (same claims as `rls_users_roles.test.sql`).
   - **Service:** `src/server/places/` (or `src/server/admin/`), with the admin's own Supabase client, never the secret key. Unit tests with a fake client.
   - **UI:**
     - an admin frame from the canvas `AdminBar` with `phase=1`, on the light surface;
     - the console moves into it as `AdminHome`;
     - `/{locale}/admin/barangays` as a table on desktop and cards on phones;
     - "Showing X–Y of Z" and a pager;
     - PSA credit line;
     - all text in en/tl/ceb.
     - Sync `design/canvas-tools/src/AdminBar.src.html` with the canvas AdminBar (it is out of date).
   - **e2e:** a deep link to `/en/admin/barangays` when signed out → login → back to the list. This replaces the `?probe=1` test, as promised in #30. Plus the list renders for an admin and a non-admin is refused.
   - Then the reviewer **and** the design-checker (screens touched), and a PR without "Closes".
4. **Slice 1.6.1:**
   - Province → City filters and search, with filters and page in the URL (validated by zod, kept by the language switch);
   - empty and error states;
   - `toHaveScreenshot` at 360 / 430 / desktop.
   - **Closes #15.**
5. **Phase 1 demo:**
   - a demo script;
   - a check of every Phase 1 criterion in `phase-1-stories.md`;
   - a Vercel preview link;
   - the user's sign-off.
6. **Phase 2 kickoff** (rule 7a): scope story by story, technologies (Resend for invites, Supabase Storage for proof of office and photos, image processing for EXIF/resize: check versions), a Mermaid chart → `docs/phases/phase-2.md` → issues → approval.

## Waiting on the user
- **Squash-merge PR #34** (after CI is green again).
- **Domain:** the user buys it on Dec 17. Then:
  - give step-by-step Vercel domain and Resend DNS instructions, with direct links;
  - check Vercel's current menus with the Vercel connector (read-only).
- **Days off:** dates, to adjust the timeline.
- **Clerk dashboard screenshots:**
  - the email list (is the "password changed" email on?);
  - the Members page.

## Open questions (blocking first)
1. **Election hand-over** (needed for Phase 2 story 2.4): keep the old official's row with an end date (recommended), or delete it?
   - Keeping it means the partial indexes need `and ended_at is null`.
   - The unique `(user_id, role, barangay_id, city_id)` must then cover current rows only, so a re-elected captain can be added again.
2. **Vercel Pro before the presentation:** Hobby is for non-commercial use. Recommended before the Jan 29 demo.
3. **Name of the mayor's office role** (e.g. `city_editor`) and whether a mayor's office has one or several editors.
4. **Pending sessions:** require `app.session_active()` on personal-data tables before Phase 3? Recommended: yes.
5. **Admin first password:** a required change after the first sign-in, or accept the risk?
6. **Sign-in hero follow-up story** (full mark, skyline, console "done" step): before Phase 2's captain sign-in reuses the shell. When?
7. **Repo private around 2026-12-29:**
   - remove the CodeQL workflow **and** its required check;
   - GitHub Pro for branch protection?
8. Still open from before:
   - Clerk SMS price for PH numbers;
   - the map tile provider;
   - native-speaker review of the tl/ceb text;
   - DPA/NPC registration with a lawyer;
   - Clerk's 15-character minimum, revisited in Phase 3.

## Follow-ups (not done; pick up when relevant)
- **Canvas:**
  - wire the dead buttons listed above, if the user wants it before the presentation;
  - redraw the `Recover` choice cards with a radio circle.
- **Focus on a re-shown page:** `AdminSignIn` and `AdminRecover` don't reset `firstRender` in their `useLayoutEffect` cleanup. Only `AdminLostAuthenticator` is fixed.
- **e2e gaps from 1.5.0's review:**
  - the `password-changed` hand-over;
  - a backup code inside the reset;
  - a lockout on the reset's 2-step step;
  - coming back to the reset page after leaving it.
- **Design nits from 1.5.0:**
  - at 360 px a long email in the reset's step-2 lead breaks at its hyphens;
  - the Bisaya done chip wraps at 360 px.

## Gotchas
- **Hosted DB:**
  - `npx supabase db push --remote --dry-run` fails from a laptop. CLI 3.5 mints a temporary write role when there's no `SUPABASE_DB_PASSWORD`, and our token lacks `database_write`.
  - That is by design. CI's local `db reset` + pgTAP is the check, and the deploy log shows what was applied.
  - Never run `--remote` without `--dry-run`.
- **"Blocked" PRs:** branch protection requires the branch to be up to date.
  - For a Dependabot PR, comment `@dependabot rebase`.
  - For our PRs, run `gh pr update-branch <N>`.
  - CI then re-runs (~15 min).
- **Partial unique indexes can't be deferred:** an official swap must delete first, then insert, as separate statements in one transaction. A CTE with both runs in an unspecified order.
- **Duplicate-key errors** from the official indexes come back as `23505` with the index name. Phase 2's replace action must turn them into a translated message.
- **Canvas:**
  - Stage files in `.canvas-sync/project/`, `publish_files` (mode patch, `base_version` = latest), then delete `.canvas-sync/`. Run `rm` from the repo root, not from inside it.
  - The first publish is refused once (guests can open the canvas): send the same call again.
  - `shot.sh` can't draw `<sc-for>` inside `<tbody>`. That's a preview limitation; the canvas runtime does draw it.
  - Don't name a hole like an existing prop or object (`members` drew "[object Object]").
  - In Python on Windows, set `PYTHONIOENCODING=utf-8` before printing canvas text.
- **Cache Components / React `<Activity>`:**
  - Hidden pages keep their state and DOM: flow components reset in a `useLayoutEffect` cleanup, and element ids come from `useId`.
  - In Playwright, reload after a client navigation.
- **The `next=` return path** keeps the language it was last written in. e2e URL checks must allow `%2F(en|tl)`.
- **No inline `style` attributes in app code** (CSP): use Tailwind arbitrary classes.
- **Every `clerk.signOut()` needs `redirectUrl`.**
- **Clerk dev instance** is shared by local e2e, previews and production. Throwaway `+clerk_test` accounts; emailed test code `424242`; lockout 5 tries / 1 hour.
- **Local stack:** `npx supabase start -x studio,imgproxy,storage-api,realtime,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta`.
  - Run `npm run build` before e2e.
  - The full suite is about 7 minutes.
- **Git in the sandbox:** `checkout`, `commit` and `push` may fail with "Permission denied" on `.git/config`; rerun them outside the sandbox.
- **Vitest on Windows:** use `npm test` (the wrapper).
- **PR bodies:** only a story's last slice says "Closes #N". Check with `gh pr view N --json closingIssuesReferences`.
