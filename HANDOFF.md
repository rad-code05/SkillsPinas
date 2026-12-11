# Handoff — 2026-12-11 (session 5 → 6)

Start of next session: read CLAUDE.md (rules, decisions log, Commands), then this file. Build plan and acceptance criteria: [docs/phases/phase-1-stories.md](docs/phases/phase-1-stories.md). Account values: [docs/setup/accounts.md](docs/setup/accounts.md).

## Done this session
- **#24 merged (story 1.1, database baseline).** The first deploy failed: the Supabase CI token lacked **Connection pooling: Read only**, so `supabase link` saved no IPv4 pooler address. The user made a new token, the deploy was re-run, and the migration is applied on skillspinas-dev.
- **Branch protection:** "Database: migrations and RLS" is a required check on `main` (6 required checks).
- **#25 merged (story 1.2, places).** Surigao del Norte from PSA PSGC (as of 30 September 2026) is applied on skillspinas-dev: 1 region, 1 province, 1 city, 20 municipalities, 335 barangays. `user_roles` now has its scope columns, and `src/server/places/` has the service. Issue #11 is closed. Details are in [docs/data/places.md](docs/data/places.md).
- **Vercel connector:** the claude.ai Vercel connector is signed in. 112 deny rules (verb globs) in `.claude/settings.local.json` block the write tools of both `mcp__claude_ai_Vercel__*` and `mcp__vercel__*`; this was tested.
- **Clerk set up (development instance):**
  - The app is named `SkillPinas` (typo, cosmetic; the user may rename it).
  - Settings: Invite-only, Test mode on, authenticator + backup codes, Require MFA on, SMS off.
  - Supabase integration enabled. Clerk domain `https://careful-iguana-9441.clerk.accounts.dev` is added in Supabase → Third-Party Auth (screenshot confirmed).
  - Keys are in `.env.local` and in **repository** secrets `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.

## In progress: story 1.3 first admin sign-in (#12), branch `feat/admin-first-sign-in`
- Two commits so far (pushed, no PR yet). It holds the decision log entry (Device Trust stays on), the criterion added to the stories file and issue #12 (handle `needs_client_trust` with the emailed 6-digit code before `setup-mfa`), the Clerk and Supabase dashboard paths fixed in the setup guides, and the open question "one captain per barangay" in CLAUDE.md.
- **Facts already checked in Context7 (2026-12-11):**
  - Device Trust fires only for a valid password on a new device with no MFA, so once MFA is on it never fires (MFA takes precedence: `needs_second_factor`).
  - With Cache Components, `ClerkProvider` goes **inside `<body>`**, without `dynamic`. Code that reads the request (`auth()`, `currentUser()`) needs a `<Suspense>` boundary. For dynamic admin pages, use `<Suspense><ClerkProvider dynamic>` in the admin layout only.
  - `clerkMiddleware` lives in `proxy.ts`.
- **Latest npm versions (2026-12-11):** `@clerk/nextjs` 7.13.0, `@supabase/supabase-js` 2.120.0, `@clerk/testing` 2.3.17. Add packages via the Linux-container lockfile command in CLAUDE.md, not `npm install` on Windows.
- **Next steps:**
  1. Read the canvas artboards `AdminLogin`, `Join` (admin variant), `TwoFactor` / `Auth` and their `m-` frames (follow CLAUDE.md "Working on the design canvas"). Pick the screen for the emailed-code step: reuse the 6-digit code screen.
  2. Look up in Context7: Clerk Core 3 custom sign-in flows (password, `needs_client_trust`, the `setup-mfa` session task, TOTP create/verify, backup codes), `@clerk/testing` with Playwright, and Supabase third-party auth with the `accessToken` option plus local `[auth.third_party.clerk]` (our config is `supabase/config.jsonc`).
  3. Build in this order: `src/server/auth/`, server Supabase client, proxy, CSP hosts, the `admin:create` script, the login flow and console, messages en/tl/ceb, tests (unit, pgTAP/integration, e2e), then `reviewer` + `design-checker`, then the PR.
- **Before the PR is useful on previews:** the user adds the Vercel environment variables (Clerk keys, `NEXT_PUBLIC_SUPABASE_URL` = `https://bdeqobedyycimdyakvor.supabase.co`, Supabase publishable key) for Preview. Check the Vercel env-vars page with the connector first, then give the user steps **with links**.
- **E2E in CI** also needs the test admin values (phase-1.md "Where secrets live"): decide while building whether the e2e test creates its own throwaway admin (the criterion says it does, through the Backend API with `CLERK_SECRET_KEY`).

## Open questions with the user
- One captain per barangay and one mayor per city as a DB rule (recommended yes; decide before Phase 2).
- Remove the duplicate `vercel` entry from `.mcp.json`? The claude.ai connector covers it (the user hasn't answered).
- Old Supabase token without Connection pooling: confirm the user revoked it.

## Working notes
- The user wants **a direct link with every manual step** (memory: links-for-manual-steps) and short numbered steps.
- psa.gov.ph blocks bots; the user downloads PSGC files by hand into `scripts/psgc/source/` (git-ignored).
- Docker Desktop may be off at the start of a day. The pre-commit gitleaks hook and the local Supabase stack need it; never skip the hook.
- Claude never reads `.env.local` and never runs `--remote` without `--dry-run`.
