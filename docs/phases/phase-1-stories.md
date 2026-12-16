# Phase 1 — stories and build plan

**Status:** approved by the user on 2026-12-09. Each story is a GitHub Issue (label `story`, milestone **Phase 1 — Admin & places**): #7–#15. The issue is the working copy (ticked criteria); change scope here and in the issue together. Scope, technologies, charts and data rules: [phase-1.md](phase-1.md).

## Build plan

One story → one branch → one PR that closes its issue. Built in this order; a story starts only when the one before it is merged (except where "can run in parallel" says otherwise).

| Order | Story | Issue | Branch | Size | Needs from the user before it starts |
|---|---|---|---|---|---|
| 1 | 0.1 Vercel production config | #7 | `chore/vercel-config` | S | — (Vercel project exists) |
| 2 | 0.2 Static Content-Security-Policy | #8 | `feat/csp` | S | — |
| 3 | 0.3 ZAP baseline scan on previews | #9 | `chore/zap-baseline` | S | maybe: create a Vercel automation bypass secret (Claude says when) |
| 3a | 0.4 Drop the locale cookie, add COOP (from the first ZAP run) | #22 | `fix/cookie-coop` | S | — |
| 4 | 1.1 Database baseline | #10 | `feat/db-baseline` | M | Supabase org + `skillspinas-dev` project; project ref; 3 GitHub secrets |
| 5 | 1.2 Surigao del Norte places | #11 | `feat/places-surigao` | M | — |
| 6 | 1.3 First admin sign-in | #12 | `feat/admin-first-sign-in` | L | Clerk app set up (accounts.md), Test mode on; keys in `.env.local`, Vercel, GitHub |
| 7 | 1.4 Returning admin sign-in | #13 | `feat/admin-sign-in` | M | — |
| 8 | 1.5 Admin recovery | #14 | `feat/admin-recovery` | M | — |
| 9 | 1.6 Admin barangay list | #15 | `feat/admin-barangays` | M | — |
| — | Phase 1 demo and sign-off | — | — | — | User runs the demo on a preview link |

Sizes: S = under a day, M = 1–2 days, L = 2–4 days of build and review. 0.3 can run in parallel with 1.1; 1.2 can run in parallel with 1.3.

**Branch protection:** (done 2026-12-10) story 1.1 adds a new required CI check ("Database: migrations and RLS"). Claude adds it to the required checks on `main` after the PR merges, and the user confirms it.

## Definition of done (every story)

Applies to every story below; the issues list only the story-specific criteria.

- Unit tests (Vitest), Playwright e2e for the affected flow (360 px phone + desktop, English), and the security checks (npm audit, Semgrep, CodeQL, gitleaks) all pass in CI.
- Every user-facing string is in `messages/en|tl|ceb.json`; the screens work in all three languages.
- Screens match the canvas artboards named in the story, on the phone sizes and desktop; `reviewer` and `design-checker` run before the PR, and their summaries go in the PR description.
- Inputs validated with zod at the boundary; no personal data (emails, names, codes, tokens) in logs.
- PR follows the template, adds its `changes/<branch>.md` file (changelog line and decisions; a CHANGELOG line before 2026-12-17) and updates CLAUDE.md / docs if a rule or command changed.

---

## 0.1 Vercel production config (#7)

**As the** team, **I want** every deployment to run in Singapore on Node 24 and every PR to get a preview, **so that** pages are fast for Philippine users and reviewers can click through each change.

**Acceptance criteria**
- [ ] `vercel.json` sets `"regions": ["sin1"]`; the Vercel deployment summary shows functions in `sin1`.
- [ ] `package.json` `engines.node` is `24.x` (not `>=24`); Vercel builds with Node 24.
- [ ] Opening a PR produces a preview deployment and the Vercel bot posts its link; merging to `main` deploys to production.
- [ ] Preview deployments stay behind Vercel Authentication (default Standard Protection); production is public.
- [ ] `.vercel/` is git-ignored.
- [ ] README has a short "Deployments" section (previews, production, where environment variables are set).

**Design:** none.
**Notes:** the project is `skills-pinas` (team `rad-3547`). No environment variables yet.

## 0.2 Static Content-Security-Policy (#8)

**As a** visitor, **I want** the site to tell my browser which scripts and connections are allowed, **so that** injected scripts can't run or send my data elsewhere.

**Acceptance criteria**
- [ ] Every route returns a `Content-Security-Policy` header built in one place (a small tested function used by `next.config.ts`).
- [ ] Directives: `default-src 'self'`; `script-src 'self' 'unsafe-inline'` (plus `'unsafe-eval'` in development only); `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: blob:`; `font-src 'self'`; `connect-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`; `upgrade-insecure-requests`.
- [ ] A Playwright test opens the home page and the 404 page in en, tl and ceb and fails on any `securitypolicyviolation` event.
- [ ] Home pages are still prerendered (static) in `next build` output; no nonce is used.
- [ ] Unit test pins the production header value, so a loosened policy shows up in review.

**Design:** none.
**Notes:** fonts are self-hosted by `next/font`, so no Google Fonts hosts are needed. Clerk and Supabase hosts are added in 1.3 and 1.1/1.6, only when used. `'unsafe-inline'` scripts are needed without nonces (see phase-1.md); a later spike may replace it with Next's experimental integrity hashes.

## 0.3 ZAP baseline scan on previews (#9)

**As the** team, **I want** an automatic OWASP ZAP baseline scan of every preview deployment, **so that** common web security problems (headers, cookies, information leaks) are caught before merge.

**Acceptance criteria**
- [ ] A workflow `.github/workflows/zap.yml` runs on each successful **Preview** deployment and scans the preview URL with the ZAP baseline, pinned (image digest or action SHA). *Changed while building:* this project sends no `deployment_status` events, so the workflow uses Vercel's recommended `repository_dispatch` (`vercel.deployment.success`), and the ZAP image runs directly instead of `zaproxy/action-baseline` (that action can't set the 7-day retention and pulls the floating `:stable` image).
- [ ] If previews are protected, the scan passes Vercel's protection with the automation bypass header; the secret is a GitHub secret, never in the repo.
- [ ] The HTML report is uploaded as a workflow artifact (7-day retention); no GitHub issue is opened automatically.
- [ ] **Report-only**: the scan never fails the PR (not a required check). Accepted findings are listed with a reason in `.zap/rules.tsv`.
- [ ] It doesn't run for production deployments or for fork PRs.
- [ ] README "Security checks" lists ZAP and how to read its report.
- [ ] After merge: the first real run is checked: status on the PR commit, artifact kept 7 days, report shows app pages (not the Vercel login), no secret or `_vercel_jwt` in the reports.

**Design:** none.
**Notes:** decided at kickoff (Q6): becomes a required check once tuned, target end of Phase 2.

## 0.4 Drop the locale cookie and add Cross-Origin-Opener-Policy (#22)

Added 2026-12-10 after the first ZAP run (#9) showed 3 warnings. Criteria are in issue #22: no `NEXT_LOCALE` cookie on any route (`localeCookie: false`), `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy` `same-origin` on every route, COEP deferred to story 1.3 and accepted as INFO in `.zap/rules.tsv`, Playwright checks, and 0 WARN in the first ZAP run after merge (the PR's own scan uses `main`'s rules file, so 90004 still warns there; 10010/10011 must already be gone).

## 1.1 Database baseline (#10)

**As the** team, **I want** the database schema to live in versioned migrations with row-level security tested on every PR, **so that** each role can only ever read its own scope, and no one changes the database by hand.

**Acceptance criteria**
- [ ] `supabase/` folder from `supabase init` (CLI 3.5.x as a dev dependency); `npx supabase start` runs the local stack in Docker; `npx supabase db reset` rebuilds it from migrations.
- [ ] First migration creates: enum `app_role` (resident, worker, captain, mayor, admin); tables `users`, `user_identities`, `user_roles` (columns as in phase-1.md §4); private schema `app` with `app.current_user_id()`, `app.has_role(role)`, `app.is_admin()` as `security definer` with a fixed `search_path`.
- [ ] RLS is **on** for every table; no insert/update/delete policies for clients. `users`/`user_identities`/`user_roles`: a user reads only their own rows; an admin reads all.
- [ ] `app.is_admin()` is true only when the user has the `admin` role **and** the token's second factor is verified (second `fva` value ≥ 0) **and** the session isn't pending (`sts` ≠ `pending`).
- [ ] pgTAP tests (`supabase/tests/*.sql`, run by `supabase test db`) prove: anon reads nothing private; a user reads only their own rows; an admin reads all; an admin token without a verified second factor, or with a pending session, reads nothing beyond their own rows; no client writes succeed.
- [ ] New CI job "Database: migrations and RLS" starts the local stack, resets it and runs the pgTAP tests on every PR.
- [ ] On merge to `main`, a workflow applies new migrations to `skillspinas-dev` (`supabase db push`) using GitHub secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID`.
- [ ] Generated TypeScript types (`supabase gen types`) are committed under `src/server/db/` and CI fails if they're out of date.
- [ ] CLAUDE.md "Commands" lists the database commands.

**Design:** none.
**Notes:** Clerk's domain in `supabase/config.jsonc` (CLI 3 format) comes in 1.3. The app doesn't call the database yet. Supabase's secret key is not used.

## 1.2 Surigao del Norte places (#11)

**As an** admin (and later every visitor), **I want** the official list of Surigao del Norte's cities, municipalities and barangays in the app, **so that** barangays can be found, filtered and later activated.

**Acceptance criteria**
- [ ] Tables `regions`, `provinces`, `cities` (`kind`: city / municipality), `barangays`, each with a unique `psgc_code`, `name` and parent id; RLS on; **everyone** (anon and signed in) can read; no one can write except migrations.
- [ ] A script in `scripts/psgc/` turns the latest PSA PSGC publication into a migration for **all of Surigao del Norte** (its region, the province, every city/municipality and barangay); the source file name, publication date and row counts are written at the top of the migration and in `docs/data/places.md`.
- [ ] Row counts in the database match the PSGC publication for Surigao del Norte (pgTAP test with the expected numbers).
- [ ] `user_roles` gets its scope columns (moved here from 1.1): `barangay_id` and `city_id` referencing the new tables, null for admin, with a check that captains have a barangay and mayors a city; the unique key becomes (user, role, scope); pgTAP tests updated.
- [ ] Official names are kept exactly, including `ñ` and other accents.
- [ ] `src/server/places/` service: list provinces, cities in a province, and barangays filtered by province, city and name search (case- and accent-insensitive); unit tests with a fake data source.

**Design:** none (the list screen is 1.6).
**Notes:** no coordinates or PostGIS yet (kickoff decision). PSGC is published by the Philippine Statistics Authority; record its terms of use in `docs/data/places.md`. Other provinces later, same script.

## 1.3 First admin sign-in (#12)

**As an** admin, **I want** to sign in for the first time with my email and password and set up my authenticator app and backup codes, **so that** my account is protected by two-step sign-in from the start.

**Acceptance criteria**
- [ ] `@clerk/nextjs` added; **only** `src/server/auth/` imports Clerk on the server, plus Clerk UI hooks under `src/components/auth/` (CLAUDE.md rule). `src/proxy.ts` combines Clerk's middleware with next-intl's.
- [ ] `src/server/auth/` exposes `getCurrentUser()` (our user id, roles) and `requireRole('admin')`. `requireRole('admin')` also checks the account has the authenticator on and **no SMS factor or phone number**; otherwise it signs out with a translated "This account can't open the admin console" message.
- [ ] A server-side Supabase client sends the Clerk session token (`accessToken` option); Supabase trusts the SkillsPinas Clerk domain (dashboard for `skillspinas-dev`, `[auth.third_party.clerk]` in `config.toml` locally); a pgTAP or integration test shows an admin token passes and a non-admin token fails.
- [ ] `npm run admin:create -- --email <e> --name <n>` (run by hand with the Clerk secret key and Supabase secret key from `.env.local`) creates a Clerk user with email only (no phone) and the matching `users`, `user_identities` and `user_roles` (`admin`) rows; it refuses to run against a production Clerk instance unless `--production` is given; it prints no secrets. Used to create the user's two admin accounts (kickoff Q3).
- [ ] `/[locale]/admin/login`: email + password → when Clerk returns `needs_client_trust` (Device Trust: first sign-in on a new device, 2-step not yet set up), enter the 6-digit code emailed by Clerk → when Clerk returns the pending `setup-mfa` task: show the QR code **and** the typed key → enter a 6-digit code → show the backup codes with "I've saved these" (required) → admin console.
- [ ] Admin console `/[locale]/admin` shows a "Signed in" panel (name, "Admin · 2-step verified") and a **Sign out** button. `/admin/*` pages are dynamic, `noindex`, and never cached.
- [ ] A signed-out visitor to `/[locale]/admin` is sent to `/[locale]/admin/login`. A pending session (2-step not set up) can't reach the console or the database.
- [ ] Clerk errors are mapped to our own translated messages (wrong password, wrong code, too many attempts, generic fallback); raw Clerk text is never shown.
- [ ] CSP gains exactly the Clerk hosts it needs (the instance's Frontend API host, `challenges.cloudflare.com`, `*.protect.clerk.com`, `img.clerk.com`, `worker-src 'self' blob:`); the 0.2 CSP test still passes on the login page.
- [ ] Public pages stay prerendered (static) in `next build` output.
- [ ] e2e (`@clerk/testing`, Clerk Test mode): each run creates a throwaway `+clerk_test` admin through the Backend API, runs the first sign-in including authenticator setup (code computed from the secret), checks the console, signs out, and deletes the user.

**Design:** `AdminFirstLogin` and `m-AdminFirstLogin` (added 2026-12-11: `Join` admin variant with `first`: email and password → emailed code → authenticator setup with QR, typed key and "Copy key" → backup codes with Copy, Download and a required "I've saved these" → "Signed in"). `AdminLogin` / `m-AdminLogin` stay the returning sign-in (story 1.4).
**Notes:** Clerk keys come from the SkillsPinas **development** instance only. Secrets: phase-1.md "Where secrets live". Check Clerk + Cache Components setup in Context7 when building (where `ClerkProvider` goes so public pages stay static).

## 1.4 Returning admin sign-in (#13)

**As an** admin, **I want** to sign in with my password and authenticator code, or a backup code if my phone isn't with me, **so that** I can get into the console quickly and safely.

**Acceptance criteria**
- [x] Email + password → 6-digit authenticator code → console.
- [x] "Use a backup code instead" accepts one backup code; a used code is refused the second time.
- [x] Wrong password, wrong code, expired code and too many attempts each show a clear, translated message; after Clerk's lockout the screen says when to try again. Clerk's sign-in attempt limits and lockout are checked in the dashboard and noted in phase-1.md.
- [x] A signed-in user without the `admin` role sees "This account can't open the admin console" and is signed out; they never see console data.
- [x] After sign-in the admin returns to the page they asked for, but only to a same-site path under `/[locale]/admin` (no open redirect); otherwise the console.
- [x] An expired session sends the admin back to the login page with a "Please sign in again" message.
- [x] The code field works with phone keyboards and autofill (`inputmode="numeric"`, `autocomplete="one-time-code"`), and is labelled for screen readers.
- [x] e2e: returning sign-in with a computed TOTP code; backup code (works once); wrong code; non-admin blocked; deep-link redirect.

**Design:** `AdminLogin`, `Join` (admin variant: code step), `m-` phone frames.
**Notes:** no "trust this device" for admins (kickoff Q5).

## 1.5 Admin recovery (#14)

**As an** admin, **I want** to reset a forgotten password, and to know what to do if I lose my authenticator, **so that** I'm never stuck, without 2-step ever being skipped.

**Acceptance criteria**
- [ ] "Forgot password?" on the admin login: enter email → 6-digit email code → new password (Clerk's password rules: at least 15 characters and not found in a data breach; no strength meter, the canvas has none, decided 2026-12-14) → then the authenticator code (or a backup code) is still required → console.
- [ ] After a password reset, the admin's other sessions are signed out ("You'll be signed out on every other device").
- [ ] The reset screen never reveals whether an email has an account (same message either way).
- [ ] "Lost my authenticator" explains: use a backup code, or ask another admin to reset your 2-step sign-in. Admins can't reset their own.
- [ ] Runbook `docs/runbooks/admin-2fa-reset.md`: how the other admin resets 2-step for an admin in the Clerk dashboard, how to confirm the person's identity first, and what to check afterwards.
- [ ] e2e: forgot-password flow with a `+clerk_test` email and test code `424242` (no real email sent), ending at the authenticator step.

**Design:** `Recover` (admin rule), `Join` (admin variant), `m-Recover`.
**Notes:** in-app "reset another admin's 2-step" comes with "People & roles" (Phase 2 or 7).

## 1.6 Admin barangay list (#15)

**As an** admin, **I want** to see and search the barangays of Surigao del Norte in the admin console, **so that** I know which barangays exist before inviting captains in Phase 2.

**Acceptance criteria**
- [ ] `/[locale]/admin/barangays` behind `requireRole('admin')`; the admin bar (`AdminBar`) shows only the sections that exist (Barangays); no dead links.
- [ ] List shows barangay, city/municipality and province; "Showing X of Y"; desktop table, phone cards.
- [ ] Filters: province, then city/municipality (options follow the province); search by barangay name (case- and accent-insensitive). Filters and page live in the URL, so a filtered view can be bookmarked; URL values are validated with zod.
- [ ] Paged (50 per page) with real links/buttons; keyboard-usable; the table has proper headers and captions for screen readers.
- [ ] Data is read with the admin's own session through RLS (not with the Supabase secret key); a pgTAP or integration test shows a non-admin can't call the admin list query.
- [ ] Empty state ("No barangays match …" with a clear-filters button) and an error state (translated message; detail only in server logs).
- [ ] CSP gains the Supabase host only if the browser calls it directly (preferred: server-side only, no change).
- [ ] Playwright screenshots (`toHaveScreenshot`) of the list on 360 px, 430 px and desktop; e2e for search + filter + paging.

**Design:** `Admin` (shell and admin bar), `AdminBarangays` (list part only: no status column, no activation actions), `m-` phone frames.
**Notes:** status column, activation and invites are Phase 2. Demo of the phase ends here.

---

## Phase 1 demo (after 1.6)

On a preview link: sign in as admin with password + authenticator code → console → Barangays → filter by Surigao City → search a barangay; switch language to Tagalog and Bisaya; repeat on a phone. Show the ZAP report and the CSP header. The user signs off the phase, and Phase 2 kickoff follows.
