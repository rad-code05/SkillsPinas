# Phase 1 — Admin & places (kickoff)

**Status:** signed off by the user on 2026-12-09. All eight recommendations (Q1–Q8 in section 6) were accepted; items marked "(confirm)" below are now decided. Account setup, kept separate from the user's other project in the same accounts: [docs/setup/accounts.md](../setup/accounts.md).

**Demo at the end of the phase:** on a Vercel preview link, the admin signs in with a password and an authenticator code, and sees the Surigao del Norte barangays in the admin console, in English, Tagalog and Bisaya, on a phone and on desktop. Every PR gets its own preview link, a Content-Security-Policy and a ZAP scan.

---

## 1. Scope

### What Phase 1 delivers

Only the **admin** has something to do in Phase 1, so we build only what the admin needs. This follows the roadmap rule that each role's sign-in arrives in the phase where that role first has work to do. The shared parts (the auth service, Clerk ↔ Supabase link, roles, row-level security (RLS), the code and backup-code screens) are built so that captains (Phase 2) and workers (Phase 3) reuse them.

### Stories in build order

| # | Story | Role | Design | Depends on |
|---|---|---|---|---|
| 0.1 | **Vercel previews.** Connect the repo to Vercel; every PR gets a preview link, `main` deploys to production; functions in Singapore (`regions: ["sin1"]` in `vercel.json`); preview environment variables set. | — (team) | — | — |
| 0.2 | **Static Content-Security-Policy.** A fixed CSP header in `next.config.ts` (no nonces, so Cache Components keep working). A Playwright check fails if any page logs a CSP violation. Clerk and Supabase hosts are added by the stories that bring them in. | everyone | — | 0.1 |
| 0.3 | **ZAP baseline scan on previews.** A GitHub Actions workflow runs the OWASP ZAP baseline against each successful preview deploy and uploads the report. Starts as **report-only** (confirm), with a rules file for accepted findings. | — (team) | — | 0.1, 0.2 |
| 1.1 | **Database baseline.** Supabase CLI project, local stack in Docker, first migration: our own `users`, `user_identities`, `user_roles` tables, helper functions, RLS on every table. pgTAP tests prove each role sees only its scope. CI runs the migrations and RLS tests on every PR; merging to `main` applies new migrations to the hosted database. | — (team) | — | — |
| 1.2 | **Surigao places data.** Region → province → city/municipality → barangay for **Surigao del Norte** (confirm), from the latest official PSGC list (Philippine Statistics Authority), loaded by a versioned migration with the PSGC codes. Public read-only. A service in `src/server/places/` lists them. | anyone (read) | — | 1.1 |
| 1.3 | **First admin sign-in.** Clerk added behind `src/server/auth/` (`getCurrentUser()`, `requireRole()`). Clerk session tokens accepted by Supabase (third-party auth). A script creates an admin (Clerk user + our `users` row + `admin` role). Admin signs in at `/[locale]/admin/login` with email + password → Clerk's pending `setup-mfa` task → scans the authenticator QR (or types the key), enters a code → sees and confirms backup codes → lands in the admin console (empty "Signed in" panel) → can sign out. | admin | `AdminLogin`, `Join` (admin variant), `TwoFactor`/`Auth` (setup step), `m-` versions | 0.2, 1.1 |
| 1.4 | **Returning admin sign-in.** Email + password → authenticator code, or a backup code instead → console. Wrong code, expired session, too many tries and "not an admin" each give a clear, translated message. A non-admin who signs in never reaches the console. | admin | `AdminLogin`, `Join` (admin) | 1.3 |
| 1.5 | **Admin recovery.** "Forgot password": email code → new password → still asks for the authenticator code (2-step is never skipped). "Lost authenticator": the screen explains that another admin must reset it (design rule); a short runbook in `docs/runbooks/admin-2fa-reset.md` covers how to do that in the Clerk dashboard until the in-app reset arrives with "People & roles". | admin | `Recover` (admin rule), `Join` (admin) | 1.4 |
| 1.6 | **Admin barangay list.** The admin console shell (`AdminBar`) and a read-only barangay list: search by name, filter by province and city, read through RLS with the admin's own session. Status column and activation buttons come in Phase 2. | admin | `Admin` (shell), `AdminBarangays` (list part), `m-` versions | 1.2, 1.4 |

Why this order:
- **0.1 first**: every later PR needs a preview link for the reviewers and for ZAP.
- **0.2 before Clerk**: adding a CSP to a working app with Clerk already in it is harder to debug than growing the CSP one host at a time.
- **1.1 and 1.2 before sign-in**: the database pipeline (migrations, RLS tests, CI) is proven on simple tables before the hard part (auth) lands on top.
- **1.3 = first sign-in includes the authenticator setup**: with "Require MFA" on, Clerk will not finish a sign-in until the user has set up a second factor, so a sign-in without the setup step cannot be demoed.

### Out of scope (and where it goes)

| Left out | Goes to | Why |
|---|---|---|
| The public log-in page (`Auth`), sign-up, mobile-number sign-in, SMS codes | Phase 2 (captain) / 3 (worker) / 5a (resident) | No other role exists yet. Admins never use SMS. |
| "Trust this device for 30 days" | Phase 2 decision | Clerk's "Require MFA" asks for the second factor on each new sign-in; see open question Q5. Admins never get it. |
| Adding admins in the app, in-app 2-step reset ("People & roles", `AdminProfile`) | Phase 2 or 7 | Phase 1 has the bootstrap script and the runbook. |
| Barangay status, invites, activation (`AdminInvites`, rest of `AdminBarangays`) | Phase 2 | They are the captain workflow. |
| Admin overview figures and charts (`Admin` overview) | Phase 7 (Reports) | No data to show yet. |
| Map coordinates / PostGIS for places | Phase 4 or 5a | No map until then ("no speculative features"). PSGC has no coordinates; boundary data is a separate source. |
| Activity log of admin actions | Phase 2 | Phase 1 admins only read. The first admin write (activation) brings the log with it. |
| Email through Resend | Phase 2 (invites) | Phase 1 emails (password reset codes) are sent by Clerk. |
| Sentry | Before the pilot (as agreed) | — |

---

## 2. Technologies and accounts

Versions checked on 2026-12-09 with `npm view`; APIs checked in Context7 (Clerk docs, Supabase docs and CLI, Next.js, Vercel).

| Area | Package / service | Version | Used for in Phase 1 | Cost in Phase 1 |
|---|---|---|---|---|
| Hosting | Vercel | — | Previews per PR, production from `main`, functions in `sin1` | Hobby (free) while building (confirm, Q1) |
| Sign-in | `@clerk/nextjs` | 7.12.4 | Custom sign-in flow with Clerk's hooks (`signIn.password`, `signIn.mfa.verifyTOTP`, `signIn.mfa.verifyBackupCode`, the `setup-mfa` session task) | **Free**: Clerk says all paid features (MFA included) work in a development instance; Pro is needed only for the production instance (pilot) |
| Sign-in testing | `@clerk/testing` | 2.3.16 | Playwright helpers and testing tokens, so e2e tests don't trip Clerk's bot protection | free |
| TOTP in tests | small TOTP library (picked and checked in story 1.3) | — | e2e tests compute the authenticator code from the test admin's secret (now a throwaway account per test, decision 2026-12-11) | free |
| Database | Supabase (Postgres), Singapore region | `@supabase/supabase-js` 2.120.0, `@supabase/ssr` 0.12.7 | Our tables, RLS, Clerk tokens as third-party auth | Free plan for the dev project (confirm the plan's limits at sign-up, e.g. pausing when idle) |
| Database tooling | Supabase CLI (`supabase` npm package) + Docker Desktop | 3.5.0 (Docker 29.8 installed) | Local stack, `supabase db reset`, migrations, `supabase test db` (pgTAP) for RLS tests, `supabase db push` to the hosted project | free |
| CI | `supabase/setup-cli` action | v3.2.0 (pin to SHA) | Runs the local stack in CI for migration + RLS tests | free |
| Security scan | ZAP baseline (`ghcr.io/zaproxy/zaproxy` 2.17.1, pinned by digest; run directly, see story 0.3) | 2.17.1 | Baseline scan of each preview | free |
| Input validation | `zod` | 4.6.7 | Schemas for every form and route handler (first used in 1.3) | free |
| Text | next-intl | 4.16.4 (4.17.1 available; bump in its own Dependabot PR) | All sign-in and console text in en/tl/ceb | free |

**Facts from the docs that shape the plan**
- **Clerk has no Tagalog or Bisaya** in `@clerk/localizations`. Its ready-made sign-in screens could only be translated by hand, and they don't match the canvas. So we build **custom flows**: our own screens and next-intl text, using Clerk's hooks. Clerk's error codes are mapped to our own translated messages.
- **"Require multi-factor authentication"** (Clerk dashboard) leaves a new user's session *pending* with a `setup-mfa` task until a second factor is set up. Our flow handles that task (story 1.3). Pending sessions must not reach the console or the database (the `sts` claim in the token says `pending`).
- **Clerk ↔ Supabase**: Clerk's "Connect with Supabase" adds a `role: authenticated` claim to Clerk session tokens; Supabase is told to trust the Clerk domain (dashboard for hosted, the `auth.third_party.clerk` section of `supabase/config.jsonc` for local; CLI 3 uses JSONC instead of `config.toml`). Our server passes the Clerk token to supabase-js through its `accessToken` option, and RLS reads `auth.jwt()`.
- **Which factor was used is not in the token.** The `fva` claim only says how many minutes ago the first and second factors were verified (`-1` = never). So "admin = authenticator only" is enforced by the account itself: admin accounts are **email only, no phone number**, so SMS can't be set up; `requireRole('admin')` also checks on the server that the user has the authenticator on and no SMS factor.
- **CSP and Cache Components**: Next.js says nonces need fully dynamic pages and break static shells. So the CSP is static, and `script-src` needs `'unsafe-inline'` (Next's inline bootstrap scripts). We make every other directive strict (`object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'self'`, a `connect-src` allow-list). Clerk needs its own Frontend API host, `challenges.cloudflare.com` and `*.protect.clerk.com` in `script-src`/`connect-src`/`frame-src`, `img.clerk.com`, `worker-src 'self' blob:`, and `style-src 'unsafe-inline'`. Next 16 also has an experimental "external browser runtime" with integrity hashes that may let us drop `'unsafe-inline'`; that's a later spike, not Phase 1.
- **Vercel Hobby** allows one function region (we only need `sin1`) but is meant for non-commercial use (decided 2026-12-16: Pro around 22 January 2027, see docs/decisions.md, or `changes/` until the next fold).

### Accounts the user creates (Claude can't create accounts)

Step-by-step guide, including how to keep SkillsPinas separate from the user's other project in the same Clerk, Supabase and Vercel accounts: [docs/setup/accounts.md](../setup/accounts.md).

| Service | What to create | Notes |
|---|---|---|
| **Vercel** | Sign in with GitHub (`rad-code05`), import `SkillsPinas` | Before story 0.1. Hobby plan for now (Q1). |
| **Supabase** | A **new organisation** `SkillsPinas` and one project `skillspinas-dev`, region **Southeast Asia (Singapore)**; keep the database password in a password manager | Before story 1.1. The production project comes at pilot readiness. |
| **Clerk** | A **new application** `SkillsPinas` in the existing account (separate from the other project), **development instance** only. Sign-in options: email + password; MFA: authenticator app + backup codes, "Require MFA" on (SMS MFA added in Phase 2); public sign-up **off** for now | Before story 1.3. Production instance + Pro plan at pilot readiness. |
| Resend | Not needed in Phase 1 | Phase 2. |

Two admin accounts are created by the bootstrap script in story 1.3: the user's own and a second one (confirm, Q3), so one admin can always reset the other.

### Where secrets live

Never in the repo (gitleaks blocks it in CI and pre-commit; the repo is public until just before the pilot; changed 2026-12-17).

| Secret | `.env.local` (dev) | Vercel (Preview + Production) | GitHub Actions secrets |
|---|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (public by design) | ✓ | ✓ | ✓ (e2e) |
| `CLERK_SECRET_KEY` | ✓ | ✓ | ✓ (e2e) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (public by design; RLS protects the data) | ✓ (local stack values) | ✓ (dev project) | — (CI uses the local stack) |
| Supabase secret (service-role) key | only for the bootstrap script, run by hand | **no** — the app never uses it in Phase 1 | — |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID` | — | — | ✓ (apply migrations on merge to `main`) |
| `VERCEL_AUTOMATION_BYPASS_SECRET` (Vercel "Protection Bypass for Automation"; previews are protected) | — | (created in Vercel) | ✓ (ZAP scan of previews) |

Kickoff plan; the current list (with the GitHub Environment `dev-database` and Dependabot secrets) is in [docs/architecture.md](../architecture.md#where-secrets-live). All values are from the **development** Clerk instance and the **dev** Supabase project; no real person's data is in either.

---

## 3. Workflow charts

### Screens and hand-offs (admin)

```mermaid
flowchart TD
    A([Admin opens /en/admin/login]) --> B[Email + password]
    B -->|wrong| B
    B -->|"forgot password"| R1[Email code → new password]
    R1 --> C
    B -->|ok, first time: session pending 'setup-mfa'| S1[Scan QR or type key in authenticator]
    S1 --> S2[Enter 6-digit code]
    S2 -->|wrong| S2
    S2 --> S3[Show backup codes → 'I saved them']
    S3 --> G
    B -->|ok, returning| C[Authenticator code]
    C -->|"use a backup code"| C2[Backup code — each works once]
    C -->|"lost my authenticator"| L[Message: another admin resets it<br/>runbook: Clerk dashboard]
    C -->|ok| G{Server: requireRole 'admin'<br/>2nd factor verified? authenticator on?<br/>no SMS factor?}
    C2 -->|ok| G
    G -->|no| X[“This account can't open the admin console” + sign out]
    G -->|yes| D[Admin console: Signed in]
    D --> E[Barangays: search, filter by province / city]
    D --> F([Sign out])
```

### How the Clerk session reaches Supabase RLS

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (admin)
    participant C as Clerk (dev instance)
    participant N as Next.js server (Vercel sin1)
    participant S as Supabase Postgres (Singapore)
    B->>C: password, then authenticator code (Clerk hooks, our screens)
    C-->>B: session cookie (short-lived JWT: sub, sid, fva, sts, role=authenticated)
    B->>N: GET /en/admin/barangays
    N->>N: proxy.ts: Clerk middleware + next-intl locale
    N->>N: src/server/auth: getCurrentUser() → requireRole('admin')
    N->>S: supabase-js query, accessToken = Clerk session token
    S->>S: verify JWT against Clerk domain (third-party auth)
    S->>S: RLS: app.current_user_id() maps sub → our user id<br/>app.is_admin() checks user_roles + fva[2nd] ≥ 0 + sts ≠ pending
    S-->>N: only the rows this admin may see
    N-->>B: rendered page (no personal data in logs)
```

---

## 4. Data and privacy

### Tables (Phase 1)

| Table | Columns (main ones) | Who can read (RLS) | Who can write |
|---|---|---|---|
| `users` | `id` uuid (ours), `display_name`, `status` (active/disabled), `created_at` | the user themselves; admins | migrations / bootstrap script only |
| `user_identities` | `user_id`, `provider` (`clerk`), `external_id` (Clerk user id), unique (`provider`, `external_id`) | the user themselves; admins | bootstrap script only |
| `user_roles` | `user_id`, `role` (enum: resident, worker, captain, mayor, admin), `barangay_id` / `city_id` (scope, null for admin; added in story 1.2 with the places tables), `granted_by`, `granted_at` | the user themselves; admins | bootstrap script only (in-app granting comes with invites in Phase 2) |
| `regions`, `provinces`, `cities` (`kind`: city / municipality), `barangays` | `psgc_code` (unique), `name`, parent id | **everyone** (public data, anon + signed in) | migrations only |

- Our own `users.id` is the key everywhere; the Clerk id lives only in `user_identities`. Moving to Better Auth later = a new `provider` value + a user migration.
- Helper functions live in a private `app` schema (`app.current_user_id()`, `app.has_role()`, `app.is_admin()`), are `security definer` with a fixed `search_path`, and are tested with pgTAP.
- **Defence in depth**: admin RLS also requires the token's second factor to be verified (second `fva` value ≥ 0, i.e. `(auth.jwt()->'fva'->>1)::int >= 0`) and the session not pending, so even a bug in the app can't let a half-signed-in user read admin data.
- No table allows client-side insert/update/delete in Phase 1.
- The roles enum holds all five agreed roles now (they are decided, and enum changes later cost a migration each).

### Personal data collected in Phase 1

| Data | Where it's stored | Why | Notes |
|---|---|---|---|
| Admin email, password, authenticator secret, backup codes | **Clerk** only (hashed / encrypted by Clerk) | sign-in | Not copied to Supabase. |
| Admin display name | Supabase `users` | shown in the console | |
| Clerk user id | Supabase `user_identities` | link session → our user | an internal id, not shown |
| Places (PSGC) | Supabase | public directory | not personal data |

Rules (Data Privacy Act, RA 10173):
- Collect only the above. No phone number for admins.
- **Never log** emails, names, codes or tokens; logs carry our user id and a request id only.
- Clerk stores its data outside the Philippines (cross-border transfer). Add to the existing lawyer question on NPC registration before real users sign up.
- Test and preview data uses made-up test accounts only.

### Security checklist for the phase

- 2-step on every admin sign-in; authenticator only; backup codes once each.
- Brute-force protection: rely on Clerk's built-in sign-in attempt limits and lockout (settings checked in story 1.4). Our own rate limiter arrives with our first endpoint that sends SMS or accepts posts (Phase 2).
  - Checked 2026-12-11 (story 1.4, slice 1.4.2), Clerk dashboard → "Lock accounts after failed sign-ins": **on**, **5** failed sign-ins in a row (Clerk's minimum; lowered from the default 10 by the user on 2026-12-11), lockout **1 hour** (time limit, not "until unlocked": with one admin, nobody but the Clerk dashboard owner could unlock). The same duration applies when an account is locked from the dashboard or the Backend API. Clerk also rate-limits code attempts to 3 per 10 seconds per IP address (`429` with `Retry-After`).
  - What the admin sees: a locked account → "…locked. Try again after {time}" (Clerk's `lockoutExpiresInSeconds`, shown in the browser's time zone), or "Ask another admin to unlock it" when the lockout has no end; a rate limit → "Wait {seconds} seconds"; an expired sign-in attempt → back to email and password. Revisit the attempt limit when residents and workers sign in (Phase 3): 5 may be strict for them.
- Session lifetime (story 1.4, slice 1.4.3): Clerk dashboard → Sessions, **Maximum lifetime** and **Inactivity timeout**: checked 2026-12-11 (user's screenshot): **Maximum lifetime on, 7 days** (Clerk's default); Inactivity timeout off at first, then **on, 120 minutes** (user, 2026-12-11); Reverification window 10 minutes; native sessions "Same as web"; Multi-session handling off. Both lifetime settings carry a "Pro" badge (free on the development instance, a paid plan in production). Changes apply only to sessions created after saving. The inactivity timeout is there because admins approve people: a console left open shouldn't stay signed in for days. It applies to every user of the instance, so revisit it when residents and workers sign in (Phase 3). When a session ends, the server notices once its short-lived session token runs out (up to a minute, Clerk verifies it without a network call); an open console then goes to the login with "Please sign in again" by itself.
- Password and account discovery (story 1.5, slice 1.5.0), checked 2026-12-14 from the user's screenshots:
  - Clerk dashboard → User & authentication → Password → "Update password requirements": **minimum length 15** (Clerk's default is 8; NIST's guidance for a password-only first factor), **Reject compromised passwords on** (HaveIBeenPwned; also asks a user whose correct password later appears in a breach to replace it), **Enforce minimum password strength off**, character rules off (Pro plan). Long + breach check beats composition rules. The minimum is instance-wide: revisit when residents and workers sign up (Phase 3), 15 may be heavy on a phone keyboard. Our copy of the rule: `src/lib/password-policy.ts` (the reset form and `npm run admin:create` check it first).
  - Clerk dashboard → Protect → Sign-in security → Prevent user enumeration: **Strict** (user, 2026-12-14; default Bulk). Clerk's own answers then never say whether an email has an account (a wrong password and an unknown email both return `form_password_or_identifier_incorrect`; a reset for an unknown email goes on to the code step). Our screens already said the same either way; the limits Clerk lists for Strict apply to its prebuilt `<SignIn />` sign-in-or-up, not to our custom, invite-only flows.
- Every input validated with zod at the boundary; the server never trusts a role sent by the browser.
- `/admin/*` pages are dynamic and never cached; public pages stay static.
- CSP + existing headers; ZAP baseline on every preview; `npm audit`, Semgrep, CodeQL, gitleaks unchanged.

---

## 5. Testing per story

| Story | Unit (Vitest) | Database (pgTAP) | e2e (Playwright, 360 px + desktop, en) |
|---|---|---|---|
| 0.1 | — | — | existing tests also run against the preview URL (smoke) |
| 0.2 | CSP string builder | — | no CSP violations on every page |
| 0.3 | — | — | ZAP report uploaded |
| 1.1 | — | RLS: anon sees nothing private; user sees own rows only; admin sees all; pending session / no 2nd factor sees nothing | — |
| 1.2 | places service | public read, no writes | — |
| 1.3–1.5 | `src/server/auth` with a fake Clerk; error-code → message mapping | admin token passes, non-admin token fails | first sign-in + setup, returning sign-in, backup code, wrong code, non-admin blocked, forgot password (Clerk test-mode email codes, no real email sent) |
| 1.6 | list/filter service | admin-only console data | search + filter; screenshots on the phone sizes |

**Trade-off (confirm, Q4):** sign-in e2e tests call the real Clerk **development** instance (using Clerk's test mode, so no real email or SMS is sent). That is a network dependency in CI. The alternative, faking Clerk in the browser, would test our fake instead of the real flow. Recommended: real dev instance for e2e, fakes in unit tests.

**CI change needed:** the e2e job currently runs inside the Playwright container, where Docker (needed for the local Supabase stack) isn't available. Story 1.1 moves the database tests into their own job; story 1.3 decides how e2e gets a database (local stack on the runner, then Playwright in its container via `docker run`, or the hosted dev project).

---

## 6. Decisions and open questions from the kickoff

### Decided at the kickoff (all recommendations accepted, 2026-12-09)

| # | Question | Recommendation | Why |
|---|---|---|---|
| Q1 | Vercel plan | **Hobby while building; Pro before the pilot** (or before any investor demo with real users) | No users or revenue yet; Pro is per-seat monthly. Hobby's terms are non-commercial, so we switch before it's a business in use. |
| Q2 | Places scope | **All of Surigao del Norte** (every city/municipality and barangay), from the latest PSGC | The roadmap demo says "Surigao barangays"; the whole province costs the same as one city and makes the province/city filters real. Other provinces later, same script. |
| Q3 | Admin accounts and backup codes | **Two admins from day one; admins keep backup codes** | The design says "another admin must reset it". With one admin, a lost phone locks the platform (only the Clerk dashboard owner could fix it). Backup codes are the admin's own last resort and don't weaken the authenticator-only rule (no SMS). |
| Q4 | e2e against real Clerk dev instance | **Yes** (test mode, no real messages) | See section 5. |
| Q5 | "Trust this device for 30 days" on the canvas | **Decide in Phase 2; never for admins** | Clerk's "Require MFA" doesn't document skipping the second factor on a trusted device. It may need to become "stay signed in on this device" instead. |
| Q6 | ZAP | **Report-only first**, required check once the false positives are tuned (target: end of Phase 2) | A noisy blocking check on day one trains everyone to ignore it. |
| Q7 | Migrations to the hosted dev database | **Applied automatically on merge to `main`**; previews share the dev database | Simplest; a PR that changes the schema is tested on the local stack in CI before it reaches the shared database. Per-PR database branches cost extra. |
| Q8 | Admin sign-in URL | `/[locale]/admin/login`, linked from nowhere public in Phase 1 | Matches the design (admins have no sign-up); Phase 2's public log-in page adds the "Admin sign-in" link. |

### Still open (carried from CLAUDE.md)
- Clerk SMS price to PH numbers — needed in Phase 2, not Phase 1.
- Data Privacy Act / NPC registration, now including Clerk's cross-border transfer.
- Native-speaker reviewers for Tagalog and Bisaya (Phase 1 adds the sign-in and console text).
- Repo goes private ~2026-12-29 — falls inside this phase; remove CodeQL from required checks then.

### Next steps
1. ~~User answers Q1–Q8 and signs off this document.~~ Done 2026-12-09.
2. ~~Write the stories as GitHub Issues and get approval.~~ Done 2026-12-09: approved in [phase-1-stories.md](phase-1-stories.md) (with the build plan) and created as GitHub Issues #7–#15, milestone "Phase 1 — Admin & places".
3. User sets up the accounts following [docs/setup/accounts.md](../setup/accounts.md) (Vercel before 0.1, Supabase before 1.1, Clerk before 1.3).
4. Build story 0.1 on its own branch.
