# Follow-ups

Small unfinished work that isn't a story yet. Take an item into the story it fits, or ask the user to make it an issue; remove it here when it is done or dropped. (CLAUDE.md rule 8: never keep these only in HANDOFF.md.)

## Phase 1 criteria check (2026-12-16): gaps to close
All 70 criteria of #7–#15 and #22 were met (52 as written, 18 with a recorded change) and ticked, each change with a "Changed:" line in its issue; main CI for `80eb00e` green. These gaps were found on the way (four more were closed in the Phase 2 kickoff PR: expired-code and `app` helper decisions, ZAP 10098 reason, runbook step). Every session handoff asks the next session to check this list until it is empty (user, 2026-12-16: leave no gaps).
- [ ] `src/server/places/` has a service and a fake source but no real data source; the admin list calls `admin_list_barangays` directly. Phase 4 (public places pages) either uses it with a real Supabase source or removes it.

## Captain invites (slice 2.1.0)
- The invite form picks barangays in the first province only (only Surigao del Norte is loaded). Before a second province: a province choice on the form (`inviteFormData`, `src/server/admin/invites.ts`).
- The picker sends all of a province's barangays to the browser (335 rows, about 30 KB in the page). Fine for one province; with a much larger one, search on the server instead.
- Previews and production send no real email until the domain is verified (23 December): every send fails there and the invite stays Not sent (no outbox on Vercel: previews share the database with production). Steps in [docs/setup/domain-and-email.md](setup/domain-and-email.md). Planned: 23 December session.

## Flaky test (seen 2026-12-18, PR #55's two CI runs)
- `admin-barangays.spec.ts` "filters and search live in the address…" failed its first try in both runs (phone-360, then desktop) and passed on retry: near its end the admin lands on `/en/admin/login?…&reason=expired`. The same runs log Clerk "FAPI request failed after 4 attempts", so the likely cause is a session token the shared Clerk dev instance did not refresh in time on a long test. Not proven yet. Planned: slice 2.2.4. Find out where `reason=expired` comes from in that case, then either split the test or have the proxy tell a refresh failure apart from an ended session. Record the outcome in `docs/gotchas.md`.

## Tests missing (from slice 1.5.0's review)
- e2e: the `password-changed` hand-over from the reset to the login.
- e2e: a backup code inside the reset's 2-step step.
- e2e: a lockout on the reset's 2-step step.
- e2e: coming back to the reset page after leaving it.
- The four reset e2e gaps above: planned in slice 2.2 (captains use the same reset).

## Design nits (from slice 1.5.0)
- Admin login (sign-in shell, story 1.3): the language switch sits on row 1 at 430 px but on row 2 at 360 px (seen in the 1.6.1 screenshot baselines). Decide one rule, like the admin bar's.
- At 360 px a long email in the reset's step-2 lead breaks at its hyphens.
- The Bisaya "done" chip wraps at 360 px.
- These three nits, plus the sign-in hero vs the canvas (full logo mark, drawn skyline, first-sign-in kicker; was an open question): planned in slice 2.2.4 (right after 2.2.1, decided 2026-12-18), before captains see more of the sign-in shell.
- From 2.2.0's design check (planned: slice 2.2.4, same screens): since the plain-hyphen fix, "2-step" and "6-digit" break at their hyphen on some widths of the password reset (en 375–440, tl 375–393 and 1280–1440, ceb 360–412): keep them on one line with a no-wrap tag in the message texts (e.g. `<nw>2-step</nw>` rendered `whitespace-nowrap`, no special Unicode). On tablet (768 px) the sign-in frame's step list pushes the card (and the join's code box) below the fold: put the card first, or show the steps only from `lg`. With the no-wrap fix, correct the decision line in `changes/feat-2.2.0-join-code.md` that calls these breaks "harmless and allowed".

## Admin bar (from slice 2.1.1's design check)
- At 768 px in Tagalog and Bisaya, "Mag-sign out" drops to its own row under the logo. Decide the bar's wrap rule together with the admin login's language-switch nit. Planned: slice 2.2.4 (with the sign-in design nits).

## Design canvas
All items below: planned in a canvas pass after slice 2.3 (user's OK before publishing).
- `design/canvas-tools/src/Join.src.html` (and `Auth.src.html`) are older than the canvas: rebuilding with `build.js` would undo the 2.0 pass. Sync the sources from the canvas before anyone runs `build.js`.
- Old wording left on artboards outside 2.0: Captain / m-Captain (Phase 3 desk), AdminProfile's activity log ("oath of office unreadable"), Admin overview, AdminOfficials, AdminBarangayList (2.3 adds its Status column). Join's step list still uses a text ✓ (not an SVG icon).
- Prototype link: "Upload your documents" on CaptainStatus opens JoinCaptain at step 1 (links can't open a step).
- AdminBarangays at 360 px: the table's Captain column sits off-screen and scrolls sideways in its box (drawn so since Phase 1). The app's own list (story 1.6) uses phone cards; 2.3 builds the status screen the same way, so the canvas stays as it is unless the user wants it redrawn.
- Dead buttons kept on purpose: Messages (Confirm booking, Mark job done, Report a problem), Settings (Change photo, Save changes, Change password), "Save draft" (PostIssue, Register), "Save to my list" (Profile), "Use my location" (GetHelp). Wire them only if the user wants them before the 29 January presentation.
- Redraw the `Recover` choice cards with a radio circle.
- JoinCaptain: draw the "Check your authenticator app" screen after the backup codes (step 4 of 6, one 6-digit code box, "Finish setting up"; slice 2.2.1, decided 2026-12-18).
- AdminHome / m-AdminHome still show the Phase 1 console (no Invites card; slice 2.1.0 added one in the app). Redraw in the next canvas pass, with the user's OK.

## Tooling
- Supabase CLI 3.6.0 (10 December) and 3.7.0 (17 December, 12:45 UTC) are out; we pin 3.5.0. On about 2026-12-24, upgrade to the newest release that is at least 7 days old then (3.7.0 qualifies from 24 December 12:45 UTC), in its own small PR: the CLI runs migrations, pgTAP and type generation in CI.

## Join page (slice 2.2.0)
- A Clerk account made by the join's sign-up whose claim never ran (the browser closed or lost the network between the two) blocks the email: a new ticket for it fails with "email already taken", and the captain sees a "contact SkillsPinas" message. Planned: slice 2.2.3 (later sign-ins): signing in with that email and password runs the claim (it is safe to retry), with an e2e test.
- Reloading or leaving the join after the account is made (authenticator or backup step) loses the step: the code is Used by then, so the captain can only go on by signing in later. The page asks before leaving. Planned: slice 2.2.3 (later sign-ins: "finish your application" runs the authenticator and backup steps), with an e2e test.
- The 24-hour cleanup job (slice 2.2.2) also deletes `app.join_code_tries` rows of past hours: today the next code check deletes them, so with no visitors a keyed IP hash (pseudonymous personal data) could stay for weeks. Planned: slice 2.2.2, with a pgTAP test.

## Captain account (from slice 2.2.1's review and design check, 2026-12-18)
- Someone already signed in who opens the join (e.g. an admin testing an invite in the same browser) gets a generic error at "Create my account". Show "You're signed in with another account" with a Sign out button, with an e2e using a signed-in admin. Planned: slice 2.2.3 (decided with the user 2026-12-18).
- `claim_captain_invite` takes the email as an argument (defence in depth only: our server reads it from Clerk). Put the email in the Clerk session token (dashboard step for the user, with its link; dev instance, production later) and read `auth.jwt()` in the database instead. Planned: slice 2.2.3 (decided 2026-12-18; the per-account tries come in 2.2.1).
- Each "Continue" makes a Clerk invitation (about 100 an hour per instance) while our global cap is 1,000 code checks an hour: one holder of a valid code with 10 IPs could use up Clerk's quota. Cap `begin_captain_join` per invite, or reuse the ticket until it expires. Planned: slice 2.2.3.
- `captain_applications.updated_at` has no trigger; add it when 2.2.3 writes status changes. Planned: slice 2.2.3.
- No way back from the password step ("Use a different code"): only a reload. Planned: slice 2.2.4 (join screens).
- The documents step has no "Sign out for now" (a shared phone keeps the session). Planned: slice 2.2.2 (it replaces that screen).
- The backup tick box has no error look on the box itself (only the error line; admin flow too), and the two backup-code columns spread wide at 768 px. Planned: slice 2.2.4.
- On the confirm screen the step list marks "Backup codes" current while the screen is about the app: decide with the canvas drawing (rename step 4, or tick it). Planned: the canvas pass after 2.3.
- Bisaya title "Pagpili og imong password" is a noun; "Pilia ang imong password" would match the other titles. Planned: mid-January translation review.
- en.json still uses the curly apostrophe (U+2019, 53 strings) and tl/ceb the ellipsis character (U+2026) from before the no-special-punctuation rule; new strings use plain characters. Both glyphs are in the Latin font subsets, so nothing renders wrong; replace them all in one go. Planned: slice 2.2.4 (texts and design of the sign-in screens).
- The design check could not compare the join with the canvas (the artifact connector failed to connect, 2026-12-18). Planned: slice 2.2.4's design check.

## Places (from slice 1.6.1's review)
- Barangay centre points for the radius search (decided 2026-12-17): PSGC has no coordinates, so `barangays` has none yet. Pick a source with a licence that allows our use (e.g. OpenStreetMap place nodes, ODbL with attribution, or the HDX/NAMRIA boundaries and their centroids), record it in `docs/data/places.md`, and load it by migration into a PostGIS `geography(Point)` column. Planned: the Phase 4 kickoff (Places pages) or at the latest 5a's first slice.
- `placeOptions` (`src/server/admin/barangays.ts`) reads every city in one query; Supabase returns at most 1000 rows (`max_rows`), so with more provinces loaded (about 1,640 cities and municipalities nationwide) the city dropdown would lose cities and bookmarked city filters would be dropped. Before a second large province: load only the chosen province's cities (or an RPC), and unit-test `placeOptions`' error and unknown-province paths.
- The admin barangay list's search box matches barangay names only: "Claver" finds nothing. Decided (user, 2026-12-17): every typed word must match the barangay or its city or municipality, accent-free, like the invite picker ("san isidro claver"); label "Search barangay, city or municipality" in en/tl/ceb; cities need an accent-free search form (as `barangays.search_name`). Planned: slice 2.3.0, with unit, pgTAP and e2e tests.
- Natural sort for numbered barangays ("Barangay 1, 2 … 10" instead of "1, 10, 11 … 2"): decided yes (user, 2026-12-17); planned: slice 2.3.0, with the Status column (database `order by` with a numeric collation, plus a test).
- Two "Clear filters" links while the no-match card shows (the form's and the card's); both go to the same place. Planned: slice 2.3.0 (drop the form's one).

## Test data for the presentation (decided 2026-12-17)
- Seed 2 test cities in Bukidnon (each with a test mayor as page content and a test barangay), test captains and workers with test skills and SAMPLE documents, invented "-Test" names, `is_test` flag (decisions in `changes/feat-2.1.1-sent-invites.md`). Planned: its own slice after Phase 3's worker registration exists (so the seed uses the real flows' tables), and before Phase 4; the Bukidnon PSGC code is checked in the PSA file then.

## Search by city or municipality (user question, 2026-12-17)
- The user expects searching by city or municipality, not only by barangay. Today: the admin barangay list filters by province and city or municipality (story 1.6), and the invite picker matches the city's name. For residents (Phase 4 Places browse, 5a find): recommended yes: find by skill within a city or municipality, the barangay optional, and a city-wide result list. Planned: confirm in the Phase 4 kickoff and write it into the Phase 4 and 5a stories' criteria (5a's "find by skill and barangay" becomes "by skill, in a city or municipality, optionally one barangay").

## SMS (decided 2026-12-17)
- `SmsSender` (interface, fake, provider adapter) beside `EmailSender`, off by default. Planned: the 5a kickoff decides the provider; built in 5a's sign-up slice.
