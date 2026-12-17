# Follow-ups

Small unfinished work that isn't a story yet. Take an item into the story it fits, or ask the user to make it an issue; remove it here when it is done or dropped. (CLAUDE.md rule 8: never keep these only in HANDOFF.md.)

## Phase 1 criteria check (2026-12-16): gaps to close
All 70 criteria of #7–#15 and #22 were met (52 as written, 18 with a recorded change) and ticked, each change with a "Changed:" line in its issue; main CI for `80eb00e` green. These gaps were found on the way (four more were closed in the Phase 2 kickoff PR: expired-code and `app` helper decisions, ZAP 10098 reason, runbook step). Every session handoff asks the next session to check this list until it is empty (user, 2026-12-16: leave no gaps).
- [ ] Weak e2e: `e2e/admin-first-sign-in.spec.ts` (~l.88) wraps the pending-token check in `if (pendingToken)`, so it can pass without asserting. Assert the token is not null, then the check. Planned: slice 2.1.0.
- [ ] `src/server/places/` has a service and a fake source but no real data source; the admin list calls `admin_list_barangays` directly. Phase 4 (public places pages) either uses it with a real Supabase source or removes it.
- [ ] The gitleaks pre-commit hook fails open in a `git worktree` (Docker mounts only the worktree; gitleaks scans 0 commits and exits 0). Make it fail closed: mount the common git dir (`git rev-parse --git-common-dir`) too, or check gitleaks' output for "0 commits scanned". Found 2026-12-16; planned: slice 2.1.0 (code change).

## Bugs
- `AdminSignIn` and `AdminRecover` don't reset `firstRender` in their `useLayoutEffect` cleanup, so focus is wrong on a page shown again (Cache Components keeps hidden pages). Only `AdminLostAuthenticator` is fixed.

## Tests missing (from slice 1.5.0's review)
- Flaky under a slow Clerk dev instance: the e2e checks right after a sign-in (`toHaveURL` with the default 5 s) failed once each in two full runs on 2026-12-16 (`admin-first-sign-in` backup codes; `admin-sign-in` 1.4.3 on desktop), with "FAPI request failed after 4 attempts" in the log; both passed on rerun. Give the post-sign-in URL checks a longer timeout (e.g. 15 s), in one place in the helpers.
- e2e: the `password-changed` hand-over from the reset to the login.
- e2e: a backup code inside the reset's 2-step step.
- e2e: a lockout on the reset's 2-step step.
- e2e: coming back to the reset page after leaving it.

## Design nits (from slice 1.5.0)
- Admin login (sign-in shell, story 1.3): the language switch sits on row 1 at 430 px but on row 2 at 360 px (seen in the 1.6.1 screenshot baselines). Decide one rule, like the admin bar's.
- At 360 px a long email in the reset's step-2 lead breaks at its hyphens.
- The Bisaya "done" chip wraps at 360 px.

## Design canvas
- Canvas pass 2.0 (2026-12-16): drafts in `.canvas-sync/drafts-2.0/` (local, git-ignored; its README lists what is left: Reject + `rejected` status, the "people can be recognised" toggle, `canvas.json` entries, publish after the user approves).
- `design/canvas-tools/src/Join.src.html` (and `Auth.src.html`) are older than the canvas: rebuilding with `build.js` would undo the 2.0 pass. Sync the sources from the canvas before anyone runs `build.js`.
- Preview tools: `dcpreview.js` drops `<sc-for>` rows inside `<tbody>`, and `shot.sh` can't measure page height (Edge `--dump-dom` returns nothing here). Patched copies in `.canvas-sync/drafts-2.0/`; bring the fixes into `design/canvas-tools/`.
- Old wording left on artboards outside 2.0: Captain / m-Captain (Phase 3 desk), AdminProfile's activity log ("oath of office unreadable"), Admin overview, AdminOfficials, AdminBarangayList (2.3 adds its Status column). Join's step list still uses a text ✓ (not an SVG icon).
- Prototype link: "Upload your documents" on CaptainStatus opens JoinCaptain at step 1 (links can't open a step).
- Dead buttons kept on purpose: Messages (Confirm booking, Mark job done, Report a problem), Settings (Change photo, Save changes, Change password), "Save draft" (PostIssue, Register), "Save to my list" (Profile), "+ Invite an official" (BarangaySetup), "Use my location" (GetHelp). Wire them only if the user wants them before the 29 January presentation.
- Redraw the `Recover` choice cards with a radio circle.

## Tooling
- Supabase CLI 3.6.0 is out (we pin 3.5.0, seen 2026-12-17). Upgrade once it is 7 days old (from about 2026-12-24), in its own small PR: the CLI runs migrations, pgTAP and type generation in CI.

## Places (from slice 1.6.1's review)
- `placeOptions` (`src/server/admin/barangays.ts`) reads every city in one query; Supabase returns at most 1000 rows (`max_rows`), so with more provinces loaded (about 1,640 cities and municipalities nationwide) the city dropdown would lose cities and bookmarked city filters would be dropped. Before a second large province: load only the chosen province's cities (or an RPC), and unit-test `placeOptions`' error and unknown-province paths.
- Natural sort for numbered barangays ("Barangay 1, 2 … 10" instead of "1, 10, 11 … 2"): the canvas sorts by letters too; ask the user before changing (database `order by` with a numeric collation).
- Two "Clear filters" links while the no-match card shows (the form's and the card's); both go to the same place. Drop the form's one then, if the user wants.
