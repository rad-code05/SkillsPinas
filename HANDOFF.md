# Handoff — 2026-12-14 (session 9 → 10)

Start of next session: read CLAUDE.md (rules, decisions log, open questions, Commands), then this file. Story 1.5 criteria: `gh issue view 14` and [docs/phases/phase-1-stories.md](docs/phases/phase-1-stories.md) §1.5. Account values: [docs/setup/accounts.md](docs/setup/accounts.md).

## State at the end of this session
- **PR #31 "feat: admin password reset (slice 1.5.0)"** is open on `feat/admin-recovery-1.5.0`, **CI all green** (lint/types/unit/build, e2e, database, gitleaks, Semgrep, CodeQL, Vercel preview, ZAP 0 warnings). Waiting for the user to **squash and merge**. Its body says "Part of #14" only (checked: `closingIssuesReferences` is empty). This handoff and the canvas-restyle docs are a second commit on the same branch.
- If the user asks for changes to #31 first: work on the same branch, rerun `npm run check` and the admin e2e (`npx playwright test e2e/admin-recover.spec.ts e2e/admin-sign-in.spec.ts e2e/admin-first-sign-in.spec.ts`, after `npm run build`), push, keep the body's review sections current.
- **Canvas** is at version `1797240506-7dde`. This session published two versions:
  - `1797237028-dd1c`: the admin `Recover` variant set to 15 characters;
  - `1797240506-7dde`: the admin "Forgot password" drawing redrawn to match the built app (decision logged 2026-12-14).
  The "Lost my authenticator" tab and the resident `Recover` still have the old buttons (outline "Back to log in" pill beside the main button, night final button, "Start over"); restyle each when it's built.
- **Clerk dashboard (dev instance), set by the user and recorded in docs/phases/phase-1.md:**
  - password minimum length 15
  - "Reject compromised passwords" on
  - strength rules and character rules off
  - user enumeration protection set to **Strict**

  The user confirmed they clicked Update.
- **Side work done this session (not in the repo, outside the project folder):**
  - `C:\Users\admdxblocal\Documents\SkillsPinas-presentation.pptx`: a 19-slide pitch deck for city officials. It names no pilot city and doesn't mention Surigao.
  - `C:\Users\admdxblocal\Documents\SkillsPinas-talking-points.docx`: the talking points.
  - Monetisation as stated by the user: ₱10/month resident membership, 10% of each agreed job price to the barangay, local vendor ads; the TESDA partnership is not monetised.
  - The pitch angle is "no platform puts the barangay at the centre". Don't claim nothing similar exists: Lodi Prohire, GoodWork.ph, Kaodim, ServisHero and Urban Company exist, and a Barangay Skilled Workers Registry bill is pending.
  - Treat all of this as product direction for later phases, not current scope.

## What slice 1.5.0 built (for context when touching it)
- **Flow.** `/{locale}/admin/recover` ([page](src/app/[locale]/admin/recover/page.tsx), [AdminRecover.tsx](src/components/auth/AdminRecover.tsx)) runs work email → emailed code → new password → 2-step code → done → return path.
  - Clerk SignInFuture calls: `signIn.create({identifier})`, then `resetPasswordEmailCode.sendCode()`, `.verifyCode({code})` (`needs_new_password`), `.submitPassword({password, signOutOfOtherSessions: true})` (`needs_second_factor`), then `mfa.verifyTOTP` / `verifyBackupCode`, then `finalize`.
- **Shared pieces.**
  - The 2-step form is [SecondFactorForm.tsx](src/components/auth/SecondFactorForm.tsx), used by both the login and the reset.
  - Frame, fields, error line and icons are in [sign-in-ui.tsx](src/components/auth/sign-in-ui.tsx).
  - Each page gets its own element ids through `useSignInIds()` (`useId`), passed to `SignInFrame` and shared by context. Reason: with Cache Components the hidden login stays in the DOM, so fixed ids appeared twice.
- **No account enumeration.** [recover-start.ts](src/components/auth/recover-start.ts) lists the Clerk codes that depend on the account: `form_identifier_not_found`, `form_password_or_identifier_incorrect` (Strict), `user_locked`, `strategy_for_user_invalid`, `not_allowed_access`.
  - Those carry on to the code step with no reset behind it (`noAttempt`: every code is "wrong", resend just says "sent").
  - Every other answer stops with its message: rate limit, bot protection, unknown codes, offline.
  - If a new Clerk code turns out to reveal an account, add it to that list (with a unit test).
- **After the new password.** `afterPassword()` decides the next step: totp → 2-step step; first sign-in not finished → login with `?reason=password-changed` ("Your new password is saved…"); no authenticator → "not allowed".
  - A lockout on the 2-step step stays there with its end time (`afterSecondFactorEnded`).
  - Any other error that ends the attempt there hands over to the login.
- **Password rule.** [src/lib/password-policy.ts](src/lib/password-policy.ts) (new folder `src/lib/` = pure rules used by browser and server) holds `PASSWORD_MIN_LENGTH = 15` and `PASSWORD_MAX_BYTES = 72` (bytes, as Clerk counts).
  - Used by the reset form, the error line (`{min}`, `{max}`) and `admin-bootstrap` (zod).
  - Change it only together with the Clerk dashboard.
- **Proxy.** In [return-path.ts](src/server/auth/return-path.ts), `decideAdminRequest` lets `/admin/recover` through for any session state, and `safeReturnPath` refuses the login and recover pages as `next`.
- **Login changes.** "Forgot?" sits beside the Password label but after the field in DOM and keyboard order (CSS grid areas, `-my-3` keeps the 44 px tap area without pushing the row).
  - The login keeps `reason=password-changed` across a language switch.
- **Messages.** New `AdminRecover` namespace in en/tl/ceb, plus new error keys under `AdminLogin.errors`. Leads and the Bisaya title use non-breaking hyphens (U+2011) in "2‑step", "6‑digit" and "pag‑usab"; e2e text matches must use U+2011 there too.
- **Accepted risk (decisions log).** The new password is saved before the 2-step code (Clerk's order). Someone in an admin's mailbox can change the password and sign out their sessions, but can't get in without the authenticator.

## Next: after the user merges #31
1. `git checkout main && git pull`, delete the local `feat/admin-recovery-1.5.0`, then create **`feat/admin-lost-authenticator-1.5.1`**.
2. **Slice 1.5.1 = lost authenticator + runbook; its PR closes #14** (the only slice PR that may say "Closes #14"). Rule 1: agree the design with the user before code. Proposal to bring:
   - **Screen:** the "Lost my authenticator" tab on `/admin/recover`, as drawn on the canvas (`AdminRecover`, second tab). "Lost your authenticator?" offers a choice:
     - **Use a backup code:** a how-to (log in with email + password, then "Use a backup code instead"), then "Back to admin log in".
     - **Ask another admin:** a video-call identity check, the other admin resets the authenticator, and it is set up again at the next log-in. Chip "Waiting for another admin".
     - No Clerk calls on this tab: it is guidance only. Restyle that tab on the canvas to the app style (decision 2026-12-14) and add the tabs to the app page (1.5.0 has no tabs).
   - **Runbook `docs/runbooks/admin-2fa-reset.md`:** how admin B resets admin A's authenticator.
     - Verify identity by video call, never by email or chat alone.
     - In the Clerk dashboard → Users → A: remove the TOTP and backup codes, and end A's sessions.
     - A signs in with their password; Clerk's setup-MFA task opens our first-sign-in authenticator setup (story 1.3 flow), with new backup codes.
     - Log who did it and when, without personal data in the repo.
     - **Check the exact Clerk dashboard steps live** (memory "Verify dashboard steps": ask the user for screenshots, since there's no Clerk MCP) and test the reset end to end with a throwaway `+clerk_test` admin.
     - Also cover the case of only one admin left, and what to do if both admins lose their phones (backup codes kept offline; Clerk support as the last resort).
   - **e2e:**
     - the tab and both choices in en/tl/ceb;
     - after a Backend-API reset of the TOTP (`@clerk/backend`, as in `e2e/helpers/accounts.ts`), the admin's next sign-in goes through authenticator setup again and `requireRole()` refuses until it's done.
   - Check whether `requireRole()` / RLS need anything for an admin with the authenticator removed (it should fail the "authenticator on the account" check and revoke the session: write a test).
3. Then **story 1.6 Admin barangay list (#15)**: propose slices first. Also add the deep-link e2e to `/admin/barangays` promised in #30 (it replaces the `?probe=1` deep-link test). Then the Phase 1 demo and sign-off.

## Follow-ups from 1.5.0's reviews (not done; pick up when relevant)
- **Ask the user:** is Clerk's "password changed" notification email on? (It tells an admin their password was changed, given the accepted risk above.) Find the exact dashboard place with the user.
- e2e gaps:
  - the `password-changed` hand-over (first sign-in not finished → reset → login finishes setup);
  - a backup code inside the reset;
  - a lockout on the reset's 2-step step;
  - coming back to the reset page after leaving it (hidden-page state reset).
- `openForgot` in `e2e/admin-recover.spec.ts` still reloads after the client navigation: Playwright strict mode also counts the hidden login page's fields. Scope locators to the visible card if a test must cover the soft navigation.
- Timing nit: on the `noAttempt` path, code submit and resend answer instantly (no network call). Low risk under Strict; accepted for now.
- Design nits:
  - at 360 px a long email in the step-2 lead breaks at its own hyphens;
  - the Bisaya done chip "Naka-sign in · 2-step nga beripikado" wraps to two lines at 360 px.

## Gotchas (read before touching the sign-in)
- **Cache Components / React `<Activity>`:** Next keeps visited pages hidden, with their state and DOM.
  - Flow components reset in a `useLayoutEffect` cleanup.
  - Element ids must come from `useId` (see `useSignInIds`).
  - In Playwright, reload after a client navigation, or a hidden page's fields are found twice.
- **No inline `style` attributes in app code:** use Tailwind arbitrary classes (e.g. `[grid-area:label]`). Don't loosen the CSP for this.
- **Every `clerk.signOut()` needs `redirectUrl`.** A server action that sets a cookie must not race Clerk's sign-out refresh.
- **Local http + production CSP:** `upgrade-insecure-requests` makes a proxy redirect of an RSC fetch go to `https://localhost` and fail; Next then does a full reload.
- **Clerk dev instance** is shared by local e2e, previews and production.
  - Tests create and delete throwaway `+clerk_test` accounts; the emailed test code is `424242`.
  - Clerk lockout is 5 tries / 1 hour, so tests that lock accounts use their own account.
- **Local stack:** start Docker Desktop (`C:\Users\admdxblocal\AppData\Local\Programs\DockerDesktop\Docker Desktop.exe`), then `npx supabase start -x studio,imgproxy,storage-api,realtime,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta`.
  - Run `npm run build` before e2e.
  - The full suite takes about 7 minutes locally (146 tests); CI takes about 17.
- A stray `C:\Users\admdxblocal\package-lock.json` (from April 2025, not ours) makes Next warn about the workspace root. Harmless; leave it unless the user wants it removed.
- **Canvas:**
  - `publish_files` only attaches files inside the project folder: stage in `.canvas-sync/project/`, publish, then delete it.
  - Read with `read_file` `paths` (saves to the scratchpad), copy into `.canvas-sync/`, edit with Python and `newline=''` (mixed CRLF/LF), check with `shot.sh` (admin: props `'{"admin":true}'`, state `'{"i":N}'`, phone: last arg `360`).
  - The canvas is open to guests outside the organization: auto mode asks once before a publish; retry the same call.
- Vitest on Windows: use `npm test` (the wrapper), not `npx vitest`.
- **PR bodies:** never write "closes #N" anywhere in a slice PR body, even in prose, or GitHub links the issue. Check `gh pr view N --json closingIssuesReferences`.

## Open questions with the user (also in CLAUDE.md)
- Clerk "password changed" email on? (new, see follow-ups)
- Focus-ring contrast on light surfaces (coral on white ≈ 2.6:1): recommended night ring. The design check flagged it again on the reset page.
- Pending sessions and "read own" RLS before Phase 3: recommended to require `app.session_active()` on personal-data tables.
- Admin first password: the reset now lets an admin choose their own password. Still open: make that a required step after the first sign-in, or accept the risk?
- Clerk's 15-character minimum is instance-wide: revisit with the lockout and inactivity settings when residents and workers sign in (Phase 3).
- Sign-in hero vs canvas (full mark, skyline, first-sign-in kicker, console "done" step): a small follow-up story before Phase 2.
- Tagalog and Bisaya review by native speakers.
- One captain per barangay / one mayor per city as a database rule: decide before Phase 2 (recommended yes).
