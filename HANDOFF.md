# Handoff — 2026-12-11 (session 6 → 7)

Start of next session: read CLAUDE.md (rules, decisions log, Commands), then this file. Build plan and acceptance criteria: [docs/phases/phase-1-stories.md](docs/phases/phase-1-stories.md) and `gh issue view 13`. Account values: [docs/setup/accounts.md](docs/setup/accounts.md).

## Working rule (new, user 2026-12-11)
Stories are built in **numbered slices** (`1.4.0`, `1.4.1`, …): one slice → one branch → one PR, sized to fit one session (CLAUDE.md rule 6). Propose the slice list at the start of a story; when slicing adds nothing, say so and let the user decide.

## Done this session
- **Story 1.3 first admin sign-in: PR #26 merged** (`91c53ff`). Email and password → emailed code (Device Trust) → authenticator setup → backup codes (required "I've saved these", kept across reload/language switch via a `sessionStorage` flag) → console. `requireRole()` checks role, 2-step, authenticator only and no phone number. Clerk runs on `/{en,tl,ceb}/admin/*` only. `npm run admin:create` creates admins. Issue #12 closed.
- **CI e2e** runs on the runner with the local Supabase stack and Playwright in the pinned container. Clerk **dev** keys are repository **and** Dependabot secrets (user set them). All 10 checks were green.
- **Vercel env vars set** by the user (Production + Preview): `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (Config), `CLERK_SECRET_KEY` (Secret), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Config). Production domain: https://skills-pinas.vercel.app. A Vercel build now fails if the Clerk key is missing.
- **Production is live** (checked 2026-12-11): https://skills-pinas.vercel.app/en/admin/login loads with Clerk; `/en/admin` sends signed-out visitors to the login. Still from `main` = story 1.3, so a returning admin can't sign in again until slice 1.4.0 is merged.
- **Decision:** the admin login keeps its plain address (no hiding, no IP allow-list); nobody can sign up (invite-only Clerk, no sign-up code, admin role only via `admin:create`).
- **Admin account created** by the user with `npm run admin:create` (one admin for now; a second person later, before story 1.5 / the pilot).
- Docs: Vercel's new Secret/Config variable types documented (applications-setup.md, README).

## In progress: slice 1.4.0 (story 1.4, #13), branch `feat/admin-sign-in-1.4.0`
- **Built and committed (pushed, no PR yet):** returning sign-in = email + password → authenticator code (`signIn.mfa.verifyTOTP`) → console, 3-step flow from the canvas `Join` admin variant (title "Enter your authenticator code", button "Sign in", note "Lost your phone? Another admin must reset…"). No authenticator on the account → "can't open the admin console". Interim `notReady` message removed. A `useLayoutEffect` cleanup resets the sign-in when Next hides the page (Cache Components keep hidden pages' state; the login came back on the backup step after sign-out). CLAUDE.md rule 6 + two decisions, CHANGELOG line.
- **Tests green locally:** `npm run check` (84 unit), full Playwright **122 passed** (new e2e: first sign-in → sign out → returning sign-in with a wrong code, then a fresh TOTP window), `npm audit` 0.
- **Next steps:**
  1. Run `reviewer` and `design-checker` on this branch (`git diff main`) — they were started at the end of session 6, but their results are lost with the session. Brief them that 1.4.1–1.4.3 are later slices and list the known canvas deviations (no full mark/skyline/EST line, footer, no "Forgot?", placeholder console).
  2. Fix what they find, run Semgrep (command in CLAUDE.md), push, open the PR "feat: returning admin sign-in (slice 1.4.0)" with "Part of #13" (not "Closes"; the last slice closes it).
- **Then the next slices** (user approved the list): 1.4.1 "Use a backup code instead" (works once); 1.4.2 expired code / too many attempts / lockout messages with "try again at …" (check Clerk's attempt limits in the dashboard, note them in phase-1.md), non-admin wording; 1.4.3 safe return to the requested `/[locale]/admin` path (no open redirect) + expired session → "Please sign in again". 1.4.3's PR closes #13.

## Open questions with the user (also in CLAUDE.md)
- Admin first password: add a "choose your own password" step after the backup codes (canvas change) or accept the risk? Recommended: add the step.
- Sign-in hero vs canvas: full logo mark, drawn skyline, first-sign-in kicker/intro, console "done" step. Recommended: a small follow-up story before the captain sign-in in Phase 2.
- Second admin: who? (needed for recovery in story 1.5.)
- Tagalog and Bisaya text needs native-speaker review.
