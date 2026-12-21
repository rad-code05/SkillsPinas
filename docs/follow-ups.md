# Follow-ups

Small unfinished work that isn't a story yet. Take an item into the story it fits, or ask the user to make it an issue; remove it here when it is done or dropped. (CLAUDE.md rule 8: never keep these only in HANDOFF.md.)

## Phase 1 criteria check (2026-12-16): gaps to close
All 70 criteria of #7–#15 and #22 were met (52 as written, 18 with a recorded change) and ticked, each change with a "Changed:" line in its issue; main CI for `80eb00e` green. These gaps were found on the way (four more were closed in the Phase 2 kickoff PR: expired-code and `app` helper decisions, ZAP 10098 reason, runbook step). Every session handoff asks the next session to check this list until it is empty (user, 2026-12-16: leave no gaps).
- [ ] `src/server/places/` has a service and a fake source but no real data source; the admin list calls `admin_list_barangays` directly. Phase 4 (public places pages) either uses it with a real Supabase source or removes it.

## Captain invites (slice 2.1.0)
- The invite form picks barangays in the first province only (only Surigao del Norte is loaded). Before a second province: a province choice on the form (`inviteFormData`, `src/server/admin/invites.ts`). Planned: the Bukidnon test-data slice (it loads the second province; session 26).
- The picker sends all of a province's barangays to the browser (335 rows, about 30 KB in the page). Fine for one province; with a much larger one, search on the server instead. Planned: checked in the Bukidnon test-data slice (session 26).
- Previews and production send no real email until the domain is verified (23 December): every send fails there and the invite stays Not sent (no outbox on Vercel: previews share the database with production). Steps in [docs/setup/domain-and-email.md](setup/domain-and-email.md). Planned: 23 December session.

## Flaky test: watch after slice 2.2.4 (from 2.2.4's review)
- Slice 2.2.4 fixed the likely cause of the flaky "filters and search" test in `admin-barangays.spec.ts` (an unrefreshed Clerk token sent to "expired"; `docs/gotchas.md`), proven by `e2e/admin-session-refresh.spec.ts`, but not proven to be the cause of the CI failures. Watch that test in the next 5 CI runs on `main` and PRs; close this when it passes first time in all of them, else investigate again. Planned: checked at the end of slice 2.2.5 (story 2.2's last slice). Runs counted so far: PR #58's runs on 1c076f8 and 10d6860 and `main`'s run on 26d86d4 (3 of 5), all four first time.
- Slice 2.2.3's full local run (20 Dec, 270 tests, Windows, 3 workers) had two more one-off failures, both "element not found" under load, both passing when rerun alone: `admin-invites.spec.ts:68` (desktop, the invalid-email alert) and `admin-sign-in.spec.ts:128` (phone-360, the authenticator key on setup). Watch them with the test above; same plan. Session 29 (21 Dec, local, 3 workers) added `admin-sign-in.spec.ts:240` (desktop, "then an admin in the same tab can reload during setup": stuck on "Loading..." at step 1 for the 5-second wait); it passed 2 of 2 at all three sizes when rerun alone. Same watch. Count so far (2026-12-21): PR #58's last two CI runs had all four pass first time; run 50761791111 had one flaky test outside the watch, `admin-sign-in.spec.ts:77` (desktop), where Clerk answered "Too many tries" and the retry passed (the shared development instance's rate limit, not a bug: watch how often it comes as the suite grows). Session 31 (21 Dec, slice 2.2.5's full local run, 3 workers, while the reviewer ran pgTAP on the same database) had 4 failures: `join-send.spec.ts:60` (phone-360) was a real test bug, fixed (it counted earlier runs' admin emails; `docs/gotchas.md`); `admin-lost-authenticator.spec.ts:132` (desktop: `reason=not-allowed` instead of `expired`), `admin-sign-in.spec.ts:150` (phone-360: the authenticator key not found, like :128) and `admin-invites.spec.ts:210` (phone-430: "Invite emailed" not shown) all passed when rerun alone. Same watch for those three; never run pgTAP or anything else against the local database during a full e2e. No "Too many tries" in that run. The second full run (after the fixes) had one failure, `join-keyboard.spec.ts:67`: a race in the test itself (Playwright's file-chooser wait, `docs/gotchas.md`), fixed and then 6 of 6 alone.

## Tests missing (from slice 1.5.0's review)
- e2e: the `password-changed` hand-over from the reset to the login.
- e2e: a backup code inside the reset's 2-step step.
- e2e: a lockout on the reset's 2-step step.
- e2e: coming back to the reset page after leaving it.
- The four reset e2e gaps above: planned in slice 2.2.6 (#59) (split from 2.2.3, user 2026-12-20, then from 2.2.5 when it ran over a session, 2026-12-21; captains use the same reset). 2.2.6 also gives captains a "Forgot?" on `/sign-in` (the reset page is admin-only today).

## Design canvas
All items below: planned in a canvas pass after slice 2.3 (user's OK before publishing).
- `design/canvas-tools/src/Join.src.html` (and `Auth.src.html`) are older than the canvas: rebuilding with `build.js` would undo the 2.0 pass. Sync the sources from the canvas before anyone runs `build.js`.
- Old wording left on artboards outside 2.0: Captain / m-Captain (Phase 3 desk), AdminProfile's activity log ("oath of office unreadable"), Admin overview, AdminOfficials, AdminBarangayList (2.3 adds its Status column). Join's step list still uses a text ✓ (not an SVG icon).
- Prototype link: "Upload your documents" on CaptainStatus opens JoinCaptain at step 1 (links can't open a step).
- AdminBarangays at 360 px: the table's Captain column sits off-screen and scrolls sideways in its box (drawn so since Phase 1). The app's own list (story 1.6) uses phone cards; 2.3 builds the status screen the same way, so the canvas stays as it is unless the user wants it redrawn.
- Dead buttons kept on purpose: Messages (Confirm booking, Mark job done, Report a problem), Settings (Change photo, Save changes, Change password), "Save draft" (PostIssue, Register), "Save to my list" (Profile), "Use my location" (GetHelp). Wire them only if the user wants them before the 29 January presentation.
- Redraw the `Recover` choice cards with a radio circle.
- JoinCaptain: draw the "Check your authenticator app" screen after the backup codes (step 4 of 6, one 6-digit code box, "Finish setting up"; slice 2.2.1, decided 2026-12-18).
- Sign-in screens vs canvas (2.2.4's design check, small differences to settle in the canvas pass: change the app or redraw): the sky header's thin white line after "CEB" and its top padding (app wordmark about 20 px higher); the hero title at 768 px (app 60 px, canvas clamp gives 36 px); AdminFirstLogin's kicker "first sign-in" and its intro (the app keeps the normal ones; "sign in" vs the canvas's "log in"); the 52 px outlined Back pill (app 44 px); the join password step's wording ("Create your password", "Continue", lock icon) and the backup step's "Continue to documents".
- My application vs CaptainStatus (2.2.3 design check): the canvas title is Poppins 600 (app 700), its section titles 22 px (app 18), its column 832 px wide (app 720), "Done" / "Still to do" 12 px regular (app 14, semibold), and a rule above the first "What you sent" row; the date order ("15 Dec 2026" vs the app's "Dec 21, 2026"; tl/ceb with the translation review). Change the app or redraw; the header itself follows the admin bar (decision 2026-12-21).
- Documents step (2.2.5's design check, older than that slice): the upload pill's focus ring also shows after a mouse click (the label uses `focus-within`; `has-[:focus-visible]` would show it for the keyboard only); at 768 px the card (512 px) is narrower than the step list (576 px) and the canvas has no tablet artboard; the canvas's "Need help? Contact SkillsPinas" line under the button isn't built (no contact page; see My application's footer above). Settle in the canvas pass.
- AdminHome / m-AdminHome still show the Phase 1 console (no Invites card; slice 2.1.0 added one in the app). Redraw in the next canvas pass, with the user's OK.

## Privacy (from slice 2.2.5's review)
- Every Clerk session token now carries the user's email (decision 2026-12-21). Check whether Supabase's API or Postgres logs keep JWT claims, and if they do, how long and who can read them. Planned: Phase 8's Data Privacy Act checks (before the pilot).

## Tooling
- Supabase CLI 3.6.0 (10 December) and 3.7.0 (17 December, 12:45 UTC) are out; we pin 3.5.0. On about 2026-12-24, upgrade to the newest release that is at least 7 days old then (3.7.0 qualifies from 24 December 12:45 UTC), in its own small PR: the CLI runs migrations, pgTAP and type generation in CI.

## Captain account (from slice 2.2.1's review and design check, 2026-12-18)
- On the confirm screen the step list marks "Backup codes" current while the screen is about the app: decide with the canvas drawing (rename step 4, or tick it). Planned: the canvas pass after 2.3.
- Dates in Tagalog and Bisaya show English month names (the join's invite card: "Dec 25, 2026"); found by 2.2.4's design check, older than that slice. Check what the `tl`/`ceb` date formats give and choose the month names with the translator. Planned: mid-January translation review.
- Bisaya title "Pagpili og imong password" is a noun; "Pilia ang imong password" would match the other titles. Planned: mid-January translation review.

## Proof of office (slice 2.2.2)
- The database can't read file bytes, so `record_proof_document` trusts that our server checked them; a captain calling it directly could record a mislabelled file of their own. The admin's application screen reads each file's first bytes again before showing it (`sniffFileType`), and serves it with the checked type. Planned: slice 2.3 (the application screen).
- The daily cleanup on the hosted project has run (session 27: counts only, no errors) but had no file to delete there yet. Once a preview join uploads a test file (after the 23 December email setup), check that the next day's run logs at least "1 file(s) deleted". Planned: the first session after 23 December.
- A real iPhone photo (HEIC) tried by hand once: expected that the picker sends JPEG. Owner: the user, on the 2.2.3 preview (Claude has no iPhone; gaps check, session 27).
- Canvas: the Join `proof` step's Upload button is drawn 40 px tall; the app uses 44 px (our tap-target rule, 2.2.2 design check). Update the canvas to match. Planned: the canvas pass after 2.3.

## Send for checking and sign-in (slice 2.2.3)
- My application shows the returned and rejected states with their title and a "Contact SkillsPinas" lead only; the reasons, the admin's note and "Send again for checking" (canvas CaptainStatus) come with the admin's return and reject actions. Planned: slice 2.3 (decision 2026-12-20).
- My application's footer leaves out two canvas details: "We email you at {email}" (our database holds no emails; reading it from Clerk on every visit isn't worth it yet) and the "Contact SkillsPinas" link (no contact page exists). Planned: the Phase 4 kickoff (About and contact pages), or redraw in the canvas pass after 2.3.
- `/sign-in` follows the Auth canvas only in part: email and password (no mobile number, no "Trust this device", no one-time-code sign-in, no Sign up tab), on the sign-in frame the other sign-in screens use, with "Continue" (canvas "Log in"); the canvas's "Other ways in" links are one note linking the captain join. Planned: the canvas pass after 2.3 (redraw the Auth login for email only), and Phase 5a (residents' sign-up and mobile numbers).
- "Forgot?" isn't shown to captains yet (the reset page is admin-only); a captain who forgets the password contacts SkillsPinas. Planned: slice 2.2.6 (moved from 2.2.5, 2026-12-21; its own issue #59 "2.2.6 Captain password reset", user 2026-12-21).
- The join page sends a returned or rejected applicant to "Sent for checking", and an activated captain at `/join` or `/sign-in` would be told "You're signed in with another account" / "can't sign in here" (an activated captain has a role, so isn't an applicant). Neither state exists before 2.3 (2.2.3 review). Planned: slice 2.3, with the returned, rejected and activated screens.

## Places (from slice 1.6.1's review)
- Barangay centre points for the radius search (decided 2026-12-17): PSGC has no coordinates, so `barangays` has none yet. Pick a source with a licence that allows our use (e.g. OpenStreetMap place nodes, ODbL with attribution, or the HDX/NAMRIA boundaries and their centroids), record it in `docs/data/places.md`, and load it by migration into a PostGIS `geography(Point)` column. Planned: the Phase 4 kickoff (Places pages) or at the latest 5a's first slice.
- `placeOptions` (`src/server/admin/barangays.ts`) reads every city in one query; Supabase returns at most 1000 rows (`max_rows`), so with more provinces loaded (about 1,640 cities and municipalities nationwide) the city dropdown would lose cities and bookmarked city filters would be dropped. Before a second large province: load only the chosen province's cities (or an RPC), and unit-test `placeOptions`' error and unknown-province paths. Planned: the Bukidnon test-data slice (session 26).
- The admin barangay list's search box matches barangay names only: "Claver" finds nothing. Decided (user, 2026-12-17): every typed word must match the barangay or its city or municipality, accent-free, like the invite picker ("san isidro claver"); label "Search barangay, city or municipality" in en/tl/ceb; cities need an accent-free search form (as `barangays.search_name`). Planned: slice 2.3.0, with unit, pgTAP and e2e tests.
- Natural sort for numbered barangays ("Barangay 1, 2 … 10" instead of "1, 10, 11 … 2"): decided yes (user, 2026-12-17); planned: slice 2.3.0, with the Status column (database `order by` with a numeric collation, plus a test).
- Two "Clear filters" links while the no-match card shows (the form's and the card's); both go to the same place. Planned: slice 2.3.0 (drop the form's one).

## Test data for the presentation (decided 2026-12-17)
- Seed 2 test cities in Bukidnon (each with a test mayor as page content and a test barangay), test captains and workers with test skills and SAMPLE documents, invented "-Test" names, `is_test` flag (decisions in `changes/feat-2.1.1-sent-invites.md`). Planned: its own slice after Phase 3's worker registration exists (so the seed uses the real flows' tables), and before Phase 4; the Bukidnon PSGC code is checked in the PSA file then.

## Search by city or municipality (user question, 2026-12-17)
- The user expects searching by city or municipality, not only by barangay. Today: the admin barangay list filters by province and city or municipality (story 1.6), and the invite picker matches the city's name. For residents (Phase 4 Places browse, 5a find): recommended yes: find by skill within a city or municipality, the barangay optional, and a city-wide result list. Planned: confirm in the Phase 4 kickoff and write it into the Phase 4 and 5a stories' criteria (5a's "find by skill and barangay" becomes "by skill, in a city or municipality, optionally one barangay").

## SMS (decided 2026-12-17)
- `SmsSender` (interface, fake, provider adapter) beside `EmailSender`, off by default. Planned: the 5a kickoff decides the provider; built in 5a's sign-up slice.
