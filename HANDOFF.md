# Handoff — 2026-12-11 (session 7 → 8)

Start of next session: read CLAUDE.md (rules, decisions log, open questions, Commands), then this file. Branch for the next slice already exists: `feat/admin-sign-in-1.4.3` (from `main` at `53f5f66`, this file is its only commit). Story 1.4 criteria: `gh issue view 13` and [docs/phases/phase-1-stories.md](docs/phases/phase-1-stories.md) §1.4. Account values: [docs/setup/accounts.md](docs/setup/accounts.md).

## Done this session (all merged to `main` by the user, squash)
- **#27 slice 1.4.0** returning sign-in: email + password → authenticator code → console. Review fixes: the `?reason=not-allowed` message survived the hidden-page reset; `afterPassword()` pure + unit-tested; refused attempt reset; submit button `min-w-40` (Tagalog wrap at 360 px).
- **#28 slice 1.4.1** "Use a backup code instead" (canvas `Join` admin variant, versions `1796989510-c4a8` / `1796991076-93b4`): same step, two modes, `signIn.mfa.verifyBackupCode`, works once. Clerk backup codes are **8 lowercase letters+digits** (seen in e2e) → input lowercased, spaces dropped, monospace box. Fix: second sign-out in the same tab hung on "Signing out…" (Cache Components kept the console hidden with state). e2e split: `e2e/admin-sign-in.spec.ts` + `e2e/helpers/admin-sign-in.ts` (`completeFirstSignIn()` returns `{secret, used, backupCodes}`).
- **#29 slice 1.4.2** messages: locked (Clerk `meta.lockoutExpiresInSeconds` → "Try again after {time}", browser time zone, day added if not today), locked with no end ("ask another admin"), rate limit (`retryAfter` → "Wait {seconds} seconds"), expired attempt → back to password. `signInError()` + `errorOnStep()` in `src/components/auth/sign-in-errors.ts`. Non-admin refused **before** 2-step setup: server action `checkAdminAccount` (passed as a prop from `login/page.tsx`) → `mayHaveRole("admin")` in `src/server/auth/service.ts` (pending session via `auth({ treatPendingAsSignedOut: false })`; ends the session; a convenience, not a gate). Fix: `clerk.signOut()` without `redirectUrl` went to `/` → `signOutHere()` stays on the login. A new accepted password drops a stale `?reason=not-allowed`.
- **Clerk lockout** set by the user: **5 failed sign-ins, 1 hour** (dashboard "Lock accounts after failed sign-ins"; recorded in phase-1.md). Production uses the Clerk **dev** instance, so this applies to the real admin too.
- **Issue #13 was closed twice by mistake**: PR bodies said "(that slice closes #13)" and GitHub treats "closes #N" anywhere as a closing keyword. Reopened. Rule (also in memory): slice PRs say only "Part of #13"; check `gh pr view N --json closingIssuesReferences` after creating. **Only 1.4.3's PR uses "Closes #13".**
- Local Playwright now runs **3 workers** (`playwright.config.ts`): with 6, parallel sign-ins against the Clerk dev instance timed out at random. CI: 1 worker, 2 retries. Full local run ≈ 3.5 min, 134 tests.

## Next: slice 1.4.3 (last slice of story 1.4; its PR closes #13)
Criteria left on #13:
1. **Return path:** after sign-in the admin returns to the page they asked for, only a same-site path under `/[locale]/admin` (no open redirect: reject `//host`, `\`, absolute URLs, encoded tricks, `/admin/login` itself, other locales' paths are fine if under `/{en,tl,ceb}/admin`); otherwise the console.
2. **Expired session:** an expired session sends the admin back to the login with "Please sign in again".
3. e2e for the deep-link redirect (others already covered). Then tick the story's checkboxes in `docs/phases/phase-1-stories.md`.

Rule 1 applies: **agree the approach with the user before coding.** Points to settle (bring a recommendation):
- Where the return path comes from. Today `requireRole()` → `redirectToLogin(role, reason?)` in `src/server/auth/index.ts` doesn't know the requested path (server components can't read the pathname). Options: the page passes it (`requireRole("admin", { returnTo })`), or the proxy (`src/proxy.ts`, `clerkMiddleware` on `SIGN_IN_AREA`) adds it. Recommend a pure, unit-tested `safeReturnPath(raw, locale)` in `src/server/auth/` used by both ends; the client (`AdminSignIn.tsx`, `goToConsole()` / `consolePath`) navigates to it after `finalize`. Query name e.g. `next`.
- How to tell "expired" from "never signed in": check Clerk docs in Context7 (session lifetime/inactivity settings in the dashboard, what the middleware sees, `__client_uat`), and whether the console can detect the session ending while open. Ask the user for the Clerk session lifetime settings (screenshot) like the lockout ones.
- Only one admin page exists today (`/[locale]/admin`), so the deep-link e2e may need a tiny test route or to use `/en/admin?x=…`; decide with the user (don't add speculative pages).
- Canvas: probably only a message ("Please sign in again") in the existing error/info line; confirm no drawing is needed.

Then: reviewer + design-checker agents (in parallel), fix, Semgrep (command in CLAUDE.md), push, PR "feat: … (slice 1.4.3)" with **"Closes #13"**, CHANGELOG line.

## After story 1.4
- **1.5 Admin recovery (#14):** forgot password (email code → new password → still 2-step), sign out other sessions, runbook `docs/runbooks/admin-2fa-reset.md`. Propose its slice list first (rule 6). Canvas: `Recover` (admin rule).
- **1.6 Admin barangay list (#15)**, then the Phase 1 demo and sign-off.

## Gotchas learned (read before touching the sign-in)
- **Cache Components / React `<Activity>`:** Next keeps visited pages hidden with their state. Any client component holding a flow resets in a `useLayoutEffect` cleanup (see `AdminSignIn.tsx`, `SignOutButton.tsx`). Tests that sign in/out twice in one tab catch this.
- **Every `clerk.signOut()` needs `redirectUrl`** (Clerk's default goes to `/`).
- **Pending sessions** (password OK, 2-step task left) can read their own rows: `app.current_user_id()` ignores `sts` (open question in CLAUDE.md, decide before Phase 3).
- **Clerk dev instance** is shared by local e2e, previews and production; tests create/delete throwaway `+clerk_test` accounts (`e2e/helpers/accounts.ts`, now with `lockTestAccount()`). Emailed test code `424242`.
- A stale `next start` on port 3100 (left by an earlier Playwright run) serves broken chunks; Playwright reuses it locally. Check `netstat -ano | grep :3100` and stop it (it's this repo's own `next start`) before `npm run e2e` if pages fail to load.
- Canvas edits: `publish_files` only attaches files inside the project folder → stage in `.canvas-sync/project/`, publish, delete the folder; for small changes `edit_version` with `path: "project/Join.dc.html"` on the live version. The canvas editor re-saves right after a publish (version bumps ~20 s later), so always re-read before editing. `shot.sh` renders an artboard for a check before publishing.
- Writing files from Python/Node in Git Bash: watch CRLF; PowerShell `.Replace` on CRLF files silently doesn't match.

## Open questions with the user (also in CLAUDE.md)
- Second admin: who, and when? Needed for "ask another admin to unlock/reset" and story 1.5.
- Focus-ring contrast on light surfaces (coral on white ≈ 2.6:1): recommended night ring.
- Pending sessions and "read own" RLS before Phase 3 (recommended: require `app.session_active()` on personal-data tables).
- Admin first password: add a "choose your own password" step, or accept the risk?
- Sign-in hero vs canvas (full mark, skyline, first-sign-in kicker, console "done" step): small follow-up story before Phase 2.
- Tagalog and Bisaya review by native speakers (new strings this session: backup-code mode, lockout messages; tl/ceb lockout text runs 3–4 lines on 360 px phones).
- Lockout at 5 attempts: revisit when residents and workers sign in (Phase 3).
