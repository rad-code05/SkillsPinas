# Handoff — 2026-12-16 (session 10 → 11)

Start of next session: read CLAUDE.md (rules, decisions log, open questions, Commands), then this file. Story 1.6 criteria: `gh issue view 15` and [docs/phases/phase-1-stories.md](docs/phases/phase-1-stories.md) §1.6. Account values: [docs/setup/accounts.md](docs/setup/accounts.md).

## State at the end of this session
- **Story 1.5 is done.** PR #31 (slice 1.5.0, password reset) and PR #32 (slice 1.5.1, lost authenticator + runbook) are squash-merged; issue #14 is closed.
- **Current branch:** `chore/one-captain-per-barangay`, made from `main` after #32. Its only commit is this handoff (pushed, no PR yet: the migration PR opens from it).
- **Canvas** is at version `1797256727-ad29`. This session published two versions:
  - `1797250623-878a`: the admin "Lost my authenticator" tab in the app style, chip "Contact another admin", and a "Lost your authenticator?" link on the admin login's 2-step step;
  - `1797256727-ad29`: a `setUp` option on `Join` (admin) that shows "Your authenticator is set up. Log in again with a code from it." on the login.
- **Clerk dashboard (dev instance):** a throwaway admin `e2e-admin-dc144691+clerk_test@example.com` was used to test the runbook (its authenticator is removed). The e2e global setup deletes `+clerk_test` accounts older than an hour, so it goes at the next e2e run.

## What slice 1.5.1 built (for context when touching it)
- **Tabs.** `/{locale}/admin/recover` has two tabs as links (`?tab=authenticator`), built by [RecoverTabs.tsx](src/components/auth/RecoverTabs.tsx), with the pure rules in [recover-tab.ts](src/components/auth/recover-tab.ts). The page passes the tabs into `SignInFrame` (new `tabs` slot). A title ending in "?" gets a coral "?" instead of the added ".".
- **"Lost my authenticator"** ([AdminLostAuthenticator.tsx](src/components/auth/AdminLostAuthenticator.tsx)): choose a way (radio cards; error key `chooseWay`), then what to do. Guidance only, no Clerk calls.
- **Login link.** `SecondFactorForm` takes an optional `lostHref`. The login passes it, so the note's `<lost>` text becomes a link; on the reset page it stays plain text.
- **Sign in again after setup.** Clerk counts setting up an authenticator as setup, not as a 2-step sign-in (`fva[1] = -1`). On a device Clerk already trusts (no Device Trust emailed code, e.g. after another admin removed the authenticator), `requireRole()` would refuse.
  - `AdminSignIn.finishSetup` reloads the session and checks [after-setup.ts](src/components/auth/after-setup.ts).
  - If no second factor was verified, it signs out, resets its state (only the query changes, so the page stays mounted) and lands on the login with `?reason=authenticator-set-up`. That reason is kept across a language switch.
- **Focus ring:** night by default; white inside `.on-dark` (the `SkyShell` root); night again inside `.on-light` (cards, footer). Coral is no longer the focus colour (CLAUDE.md design table updated).
- **Runbook** [docs/runbooks/admin-2fa-reset.md](docs/runbooks/admin-2fa-reset.md):
  1. video call;
  2. **A changes their password first** ("Forgot?" works without the authenticator);
  3. B finds A's account;
  4. B signs A out everywhere (Devices);
  5. B removes the authenticator (Two step verifications);
  6. A sets up again at once, on the call;
  7. check;
  8. record (initials and time, outside the repo).

  It names results to check ("None"), not menu labels, which weren't screenshotted.
- **Tests:**
  - `e2e/admin-lost-authenticator.spec.ts`: the tab in 3 languages, language switch, focus-ring colours, login link, and the full reset through `removeTestAuthenticator()` (Backend API `users.deleteUserTOTP`, in `e2e/helpers/accounts.ts`);
  - unit tests: `after-setup`, `recover-tab`, and `requireRole()` for no-authenticator.

## Next
1. **Small PR on this branch:** one captain per barangay and one mayor per city as a database rule (decided 2026-12-14).
   - A migration with unique indexes on the `user_roles` scope, plus pgTAP tests. Check the existing unique constraint `(user, role, barangay, city)` and the scope check constraint in `supabase/migrations/20261210101212_places_schema.sql` first.
   - Regenerate types if anything changes (Git Bash, see Commands).
   - Not a story slice: the PR body says what it does and links the decisions log; no "Closes".
2. **Story 1.6, admin barangay list (#15).** The slice plan was proposed and is **waiting for the user's approval**:
   - **1.6.0:** the admin frame from the canvas (night `AdminBar` with only "Barangays", language switch, Sign out; light surface; the console moves into it) and `/admin/barangays` listing all barangays (50 per page, table on desktop and cards on phones, "Showing X of Y"), read with the admin's own session. Plus a test that a non-admin can't run the list query, and the deep-link e2e to `/admin/barangays` that replaces the `?probe=1` test (promised in #30).
   - **1.6.1:** province → city filters, accent-insensitive search, filters and page in the URL (zod), empty and error states, `toHaveScreenshot` at 360/430/desktop. Closes #15.
   - **Before code:** check whether the places tables are readable by everyone (Phase 4 will make them public). If so, "a non-admin can't call the admin list query" needs an admin-only database function, not a table policy.
   - The canvas `AdminBarangays` is the Phase 2 activation screen (captain, workers, status, side panel, actions). Story 1.6 builds only the list part.
3. **Then the Phase 1 demo** and the user's sign-off.

## Waiting on the user
- **Clerk dashboard screenshots:**
  - the **email list** (is the "password changed" email on? related to the accepted risk in the 2026-12-14 decision);
  - the **Members** page (who can open the dashboard; the runbook assumes the other admin is a member with 2-step on).
- **Approval** of the story 1.6 slice plan above.

## Follow-ups (not done; pick up when relevant)
- **Canvas:** redraw the `Recover` "Lost my authenticator" choice cards with a radio circle, as the app shows them (design check, kept on purpose).
- **Focus on a re-shown page:** `AdminSignIn` and `AdminRecover` move focus to the title when a hidden page comes back (`firstRender` isn't reset in their `useLayoutEffect` cleanup). Fixed in `AdminLostAuthenticator` only.
- **Clerk session reverification** (one more code from the app instead of logging in again) was discussed in the review; the user chose sign out and log in again.
- **e2e gaps from 1.5.0's review:**
  - the `password-changed` hand-over;
  - a backup code inside the reset;
  - a lockout on the reset's 2-step step;
  - coming back to the reset page after leaving it.
- **Design nits from 1.5.0:**
  - at 360 px a long email in the reset's step-2 lead breaks at its hyphens;
  - the Bisaya done chip wraps at 360 px.

## Gotchas (read before touching the sign-in)
- **Cache Components / React `<Activity>`:** Next keeps visited pages hidden, with their state and DOM.
  - Flow components reset in a `useLayoutEffect` cleanup.
  - Element ids must come from `useId` (`useSignInIds`).
  - A page whose query changes stays mounted: reset its state yourself, as `finishSetup` does.
  - In Playwright, reload after a client navigation, or open a fresh page, or a hidden page's elements are found twice (they also measure as 0 px).
- **The `next=` return path** keeps the language it was last written in after a language switch; the page reads it in the current language (`safeReturnPath`). e2e URL checks must allow `%2F(en|tl)`.
- **After a server-side refusal** (`requireRole()` → `?reason=not-allowed`), the `sp_admin` marker cookie stays. The next visit to an admin page adds `&reason=expired` ("Please sign in again"). Accepted: the session did end.
- **Clerk Device Trust:** a browser that confirmed the emailed code once is trusted. A later sign-in there gets no emailed code, so no verified second factor before 2-step setup (see "Sign in again after setup" above).
- **No inline `style` attributes in app code:** use Tailwind arbitrary classes. Don't loosen the CSP for this.
- **Every `clerk.signOut()` needs `redirectUrl`.**
- **Clerk dev instance** is shared by local e2e, previews and production. Throwaway `+clerk_test` accounts; emailed test code `424242`; lockout 5 tries / 1 hour.
- **Local stack:** start Docker Desktop, then `npx supabase start -x studio,imgproxy,storage-api,realtime,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta`.
  - `npm run build` before e2e.
  - The full suite is 167 runs, about 7 minutes locally.
- **Git in this sandbox:** `git checkout`, `commit` and `push` may fail with "Permission denied" on `.git/config` or `HEAD`; rerun them outside the sandbox.
- **Canvas:**
  - `publish_files` only attaches files inside the project folder: stage in `.canvas-sync/project/`, publish, then delete it.
  - Check with `design/canvas-tools/shot.sh` (admin recover: props `'{"admin":true}'`, state e.g. `'{"mode":"phone","i":1,"how":"admin"}'`; admin login: props `'{"role":"admin"}'`; phone: last arg `360`).
  - The canvas is open to guests outside the organization: the first publish is refused once; send the same call again.
- **Vitest on Windows:** use `npm test` (the wrapper).
- **PR bodies:** only a story's last slice may say "Closes #N". Check with `gh pr view N --json closingIssuesReferences`.

## Open questions with the user (also in CLAUDE.md)
- Clerk "password changed" email on? (screenshot pending)
- Pending sessions and "read own" RLS before Phase 3: recommended to require `app.session_active()` on personal-data tables.
- Admin first password: make "choose your own password" a required step after the first sign-in, or accept the risk?
- Clerk's 15-character minimum is instance-wide: revisit with the lockout and inactivity settings in Phase 3.
- Sign-in hero vs canvas (full mark, skyline, console "done" step): a small follow-up story before Phase 2.
- Tagalog and Bisaya review by native speakers (new 1.5.1 text included).
- Map tile provider; Vercel Pro date; Clerk SMS price; repo to private around 2026-12-29 (remove CodeQL and its required check).
