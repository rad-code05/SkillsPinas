# Handoff — 2026-12-14 (session 8 → 9)

Start of next session: read CLAUDE.md (rules, decisions log, open questions, Commands), then this file. Branch for the next slice already exists: `feat/admin-recovery-1.5.0` (from `main` at `2bb2211`, this file is its only commit). Story 1.5 criteria: `gh issue view 14` and [docs/phases/phase-1-stories.md](docs/phases/phase-1-stories.md) §1.5. Account values: [docs/setup/accounts.md](docs/setup/accounts.md).

## Done this session
- **#30 slice 1.4.3** merged by the user (squash, `2bb2211`); it closed story 1.4 (#13 closed, all its boxes ticked).
  - Return path: the proxy sends a signed-out visit to an admin page to `/{locale}/admin/login?next=<path>`; `safeReturnPath()` in `src/server/auth/return-path.ts` (only `/{en,tl,ceb}/admin/*`, never the login, rewritten to the current language). Language switch keeps `next` and `reason=expired`.
  - Ended session: marker cookie `sp_admin` (no data, 7 days) **set by the sign-in and cleared by Sign out through Server Actions** (`src/server/auth/admin-marker.ts`), never by the proxy (Clerk refreshes the page during sign-out and a proxy-set marker came back: race). The proxy only reads it → `?reason=expired`; the login clears it when no one is signed in. Notice "Your session has ended. Please sign in again." shows only once Clerk has loaded with no session (a stale token in a background tab would otherwise flash it).
  - Clerk checks its short-lived token without a network call: an ended session is noticed within about a minute; an open console then moves to the login by itself (e2e waits up to 120 s).
- **Clerk session settings** (user, recorded in phase-1.md and the decisions log): maximum lifetime 7 days, **inactivity timeout 120 minutes** (instance-wide; revisit in Phase 3), reverification 10 min, multi-session off. Ask the user to confirm the inactivity toggle is saved if unsure.
- **Second admin exists** (user, 2026-12-13). Not yet written in `docs/setup/accounts.md` or CLAUDE.md: do it in 1.5.0's PR (no names or emails in the repo, just "two admins exist").
- **Story 1.5 slices approved** (user): **1.5.0** forgot password, **1.5.1** lost authenticator screen + runbook `docs/runbooks/admin-2fa-reset.md` (its PR closes #14). Add to the decisions log in 1.5.0's PR.
- **Canvas drawn** (version `1797155311-fd44`): `AdminRecover` (row 7, x 12160) and `m-AdminRecover` (mobile admin row, x 8640) = `Recover` with a new `admin` prop (like the `Join` admin variant). The admin `Join` "Forgot?" link now opens `AdminRecover`. Resident `Recover` unchanged.
  - Forgot password: work email → emailed code ("If {email} has an admin account, we sent it a code", same either way) → new password ("At least 8 characters. Don't reuse a password from another site." + "You'll be signed out on every other device") → 2-step code (authenticator, or "Use a backup code instead") → "You're back in" + chip "Signed in · 2-step verified" + "Go to the admin console". Left column: 5 steps (Find your account, Confirm with a code, New password, 2-step code, Back in) + rule "Admins can't recover their own 2-step login. Another admin must reset it."
  - Lost my authenticator (1.5.1): "Lost your authenticator?" → choose "Use a backup code" (how-to, back to admin log in) or "Ask another admin" (video-call check, reset, set up again at next log-in; chip "Waiting for another admin").

## Next: slice 1.5.0 (rule 1: still waiting for the user's OK)
Proposed design (told to the user, **not yet approved**; they asked for the canvas first, then this handoff):
1. New page `/[locale]/admin/recover`, opened from a "Forgot?" link beside the Password label on the admin login (carries `next`). Steps as on the canvas.
2. Clerk API (checked in Context7, SignInFuture, same API our sign-in uses): `signIn.create({ identifier })` → `signIn.resetPasswordEmailCode.sendCode()` → `.verifyCode({ code })` (status `needs_new_password`) → `.submitPassword({ password, signOutOfOtherSessions: true })` → status `needs_second_factor` → our existing code step → `signIn.finalize`.
3. Reuse the login's code step: plan is to hand over to `/admin/login` (Clerk keeps the half-finished sign-in in its client) and have `AdminSignIn` resume at the code step when `signIn.status === "needs_second_factor"`; if that proves flaky, extract the code step into a shared component instead.
4. No account enumeration in our UI: an unknown email still moves to the code step; every code is then "wrong or expired". Lockout / rate-limit messages reuse `sign-in-errors.ts`. Clerk's own network replies may still differ → user to check Clerk's **User enumeration protection** setting.
5. Password rules: Clerk enforces (min 8, leaked-password check); show its refusals as our translated messages. **No strength meter** (canvas has none; would need zxcvbn ≈400 kB); correct the story's "strength shown as on the canvas" wording in phase-1-stories.md.
6. e2e: `+clerk_test` email + code `424242` → new password → authenticator → console; a second browser signed in as the same admin goes to "Please sign in again"; unknown email shows the same screens. Unit tests for step/error logic.

**Waiting on the user:**
- OK on the design above and on the canvas drawing.
- Clerk screenshots: **User enumeration protection** (find the exact menu with the user; Attack protection area) and **password settings** (minimum length, reject compromised passwords, strength). Record both in phase-1.md like the lockout.

Then: build, reviewer + design-checker agents in parallel, fix, Semgrep, PR "feat: … (slice 1.5.0)" saying **"Part of #14"** only (never "closes"; check `closingIssuesReferences`), CHANGELOG line, decisions log.

## After 1.5
- **1.5.1** lost-authenticator screen (canvas tab drawn) + runbook; its PR closes #14.
- **1.6 Admin barangay list (#15)**: propose slices first; add the deep-link e2e to `/admin/barangays` promised in #30. Then the Phase 1 demo and sign-off.

## Gotchas (read before touching the sign-in)
- **Cache Components / React `<Activity>`:** Next keeps visited pages hidden with their state (and their DOM: Playwright `getByLabel` can find a hidden page's field twice; reload in tests after switching language). Flow components reset in a `useLayoutEffect` cleanup.
- **Every `clerk.signOut()` needs `redirectUrl`.** A server action that sets a cookie must not race Clerk's sign-out refresh (see the marker story above).
- **Local http + production CSP:** `upgrade-insecure-requests` makes the browser follow a proxy redirect of an RSC fetch to `https://localhost` and fail, then Next does a full reload. Don't rely on a redirect response's Set-Cookie locally.
- **Clerk dev instance** is shared by local e2e, previews and production; tests create/delete throwaway `+clerk_test` accounts (`e2e/helpers/accounts.ts`: `endTestSessions()` ends a user's sessions via the Backend API). Emailed test code `424242`.
- Stale `next start` on port 3100 (or the 3000 Playwright uses locally): check `netstat -ano | grep :3000` / `:3100` before `npm run e2e`.
- Canvas: `publish_files` only attaches files inside the project folder → stage in `.canvas-sync/project/`, publish, delete it. Canvas files have **mixed CRLF/LF** line endings: normalise before string edits. `shot.sh` renders an artboard to check it first. The editor re-saves after a publish: re-read before editing.
- Vitest on Windows: use `npm test` (the wrapper), not `npx vitest`.

## Open questions with the user (also in CLAUDE.md)
- Focus-ring contrast on light surfaces (coral on white ≈ 2.6:1): recommended night ring.
- Pending sessions and "read own" RLS before Phase 3 (recommended: require `app.session_active()` on personal-data tables).
- Admin first password: add a "choose your own password" step, or accept the risk? (1.5.0's reset flow is a partial answer: an admin can set their own password through "Forgot?".)
- Sign-in hero vs canvas (full mark, skyline, first-sign-in kicker, console "done" step): small follow-up story before Phase 2.
- Tagalog and Bisaya review by native speakers (new this session: "Paki‑sign in ulit" / "Palihug pag‑sign in pag‑usab" with non-breaking hyphens).
- Lockout at 5 attempts and the 120-minute inactivity timeout: revisit when residents and workers sign in (Phase 3).
