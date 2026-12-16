# Follow-ups

Small unfinished work that isn't a story yet. Take an item into the story it fits, or ask the user to make it an issue; remove it here when it is done or dropped. (CLAUDE.md rule 8: never keep these only in HANDOFF.md.)

## Bugs
- `AdminSignIn` and `AdminRecover` don't reset `firstRender` in their `useLayoutEffect` cleanup, so focus is wrong on a page shown again (Cache Components keeps hidden pages). Only `AdminLostAuthenticator` is fixed.

## Tests missing (from slice 1.5.0's review)
- Flaky under a slow Clerk dev instance: the e2e checks right after a sign-in (`toHaveURL` with the default 5 s) failed once each in two full runs on 2026-12-16 (`admin-first-sign-in` backup codes; `admin-sign-in` 1.4.3 on desktop), with "FAPI request failed after 4 attempts" in the log; both passed on rerun. Give the post-sign-in URL checks a longer timeout (e.g. 15 s), in one place in the helpers.
- e2e: the `password-changed` hand-over from the reset to the login.
- e2e: a backup code inside the reset's 2-step step.
- e2e: a lockout on the reset's 2-step step.
- e2e: coming back to the reset page after leaving it.

## Design nits (from slice 1.5.0)
- At 360 px a long email in the reset's step-2 lead breaks at its hyphens.
- The Bisaya "done" chip wraps at 360 px.

## Design canvas
- Dead buttons kept on purpose: Messages (Confirm booking, Mark job done, Report a problem), Settings (Change photo, Save changes, Change password), "Save draft" (PostIssue, Register), "Save to my list" (Profile), "+ Invite an official" (BarangaySetup), "Use my location" (GetHelp). Wire them only if the user wants them before the 29 January presentation.
- Redraw the `Recover` choice cards with a radio circle.
