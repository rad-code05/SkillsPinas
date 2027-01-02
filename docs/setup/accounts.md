# Accounts setup — SkillsPinas

SkillsPinas's own choices for each service. The step-by-step instructions are in the reusable playbook [applications-setup.md](applications-setup.md); follow its sections with the values below. SkillsPinas shares the Clerk (and possibly Supabase and Vercel) accounts with another project and is kept fully separate from it.

When to do each step: Vercel before story 0.1, Supabase before story 1.1, Clerk before story 1.3 (Phase 1, see [docs/phases/phase-1.md](../phases/phase-1.md)).

## GitHub — done

| Setting | Value |
|---|---|
| Repo | `rad-code05/SkillsPinas` (public until just before the public launch, then private: decided 2026-12-17) |
| Merge | squash only, merged branches deleted, `main` protected (see [docs/decisions.md](../decisions.md)) |
| Commit email | GitHub noreply address |

## Vercel — playbook section 2

| Setting | Value |
|---|---|
| Account | personal Hobby account of `rad-code05` (Pro before the public launch) |
| GitHub app access | **Only select repositories**: SkillsPinas plus the user's other Vercel repos (GitHub allows one Vercel installation per account, shared by all its projects) |
| Git → `repository_dispatch` Events | **on** (turned on 2026-12-10; the ZAP scan needs it). `deployment_status` Events: off |
| Project name | `skills-pinas` (team slug `rad-3547`), created 2026-12-09 |
| Framework / root / build | Next.js (auto) / `./` / defaults |
| Environment variables at import | **none**: each story adds its own (list in phase-1.md → "Where secrets live") |
| `IP_HASH_KEY` | **Removed in slice P.1.0** (it keyed the archived join page's per-IP limit; no code reads it since). Deleted from Vercel (Production and Preview) and from the user's `.env.local` on 2027-01-01. Per-IP limits for P.6 and P.7 are designed in their slices |
| Function region | Singapore `sin1`, set in `vercel.json` by story 0.1 |
| Node.js | 24: `engines` is `24.x` in `package.json` (story 0.1); CI reads the same field. Also set Project → Settings → Build and Deployment → Node.js Version to **24.x** so the dashboard matches |
| Deployment protection | keep the default Standard Protection + Vercel Authentication |
| Protection Bypass for Automation | created 2026-12-09 (Vercel → project → **Security** (sidebar) → Access → **Deployment Protection** → Protection Bypass for Automation → Create, label "ZAP scan (GitHub Actions)"), then store it as the GitHub secret `VERCEL_AUTOMATION_BYPASS_SECRET` with `gh secret set VERCEL_AUTOMATION_BYPASS_SECRET` (paste when asked; never in chat or the repo). Used by the ZAP scan (story 0.3) |
| Git fork protection | on |
| Domain | **skillspinas.com** (the user's, bought 2026-12-16 at **GoDaddy**, DNS on GoDaddy's nameservers; not on Vercel's domain list). Not connected yet: production still serves at `skills-pinas.vercel.app`. Connecting it (Vercel domain + Resend sending subdomain DNS) is a separate step |

## Supabase — playbook section 3

| Setting | Value |
|---|---|
| Organisation | **new** `Skills Pinas`, Free plan (Pro before the public launch); created 2026-12-10 |
| Project | `skillspinas-dev`, region **Southeast Asia (Singapore)**; Data API on, "Grant API access to new tables automatically" **off**, "Enable RLS on new tables automatically" **on**; not connected to GitHub (production project `skillspinas-prod` at pilot readiness) |
| DB password | generated; password manager. Put it in `.env.local` only to run `bash scripts/push-ci-secrets.sh`, then remove it there. Stored as `SUPABASE_DB_PASSWORD` in the GitHub Environment `dev-database` |
| Project ref | `bdeqobedyycimdyakvor` (not secret); `.env.local` + `SUPABASE_PROJECT_ID` in the GitHub Environment `dev-database` |
| Access token | **scoped** token, resource access *Project → skillspinas-dev*, permissions **Read only** on Project settings, API keys, API key secrets and **Connection pooling** (under the Database group; without it `link` saves no IPv4 pooler address and the deploy fails with "IPv6 is not supported", seen 2026-12-10), everything else No access (`db push` uses the DB password); 90-day expiry (renew by ~2027-03-10); `.env.local` + `SUPABASE_ACCESS_TOKEN` in the GitHub Environment `dev-database` (only `main` may use it) |
| Secret key (`sb_secret_…`) | never in the app or in `.env.local`; typed into the shell only for `npm run admin:create` (see "Admin accounts" below), then closed. CI's e2e job uses the local stack's well-known key, not this one |
| Cleanup secret key (slice 2.2.2) | a **separate** secret key named `cleanup` (Supabase dashboard → Project Settings → API Keys → Secret keys → New secret key), so it can be revoked alone. Stored only as `SUPABASE_SECRET_KEY` in the GitHub Environment `dev-database` (GitHub → Settings → Environments → dev-database → Add environment secret); never in `.env.local`. Used by `.github/workflows/cleanup.yml` |
| Third-party auth | Clerk, domain of the SkillsPinas development instance |

> Check first: if the other project already has 2 active free Supabase projects, pause one or choose a paid plan. Tell Claude before upgrading.

## Clerk — playbook section 4

| Setting | Value |
|---|---|
| Workspace | existing workspace is fine; a separate `SkillsPinas` workspace if a co-founder/investor will need dashboard access to SkillsPinas only |
| Application | **new** `SkillsPinas`, **development instance only** (production instance after the 4 January domain setup; Pro before the public launch) |
| Sign-in identifiers | email + password (phone with P.14, after the soft launch) |
| Multi-factor | Authenticator application **on**, Backup codes **on**, SMS **off** (until P.14), **Require multi-factor authentication on** |
| Access mode | **Invite-only** (was "Restricted"; API value `restricted`): admins come from the bootstrap script. **Block email subaddresses** stays off (`+clerk_test` e2e emails) |
| Device Trust | **on** (default; Protect → Sign-in security). Asks for an emailed code at a password sign-in on a new device while 2-step isn't set up yet, i.e. an admin's first sign-in (decision 2026-12-11) |
| Test mode | **on** (instance **Settings** page, dashboard.clerk.com/~/instance-settings): `+clerk_test` emails get no real email and accept code `424242`; used by e2e tests (locally and in CI, keys as repository secrets `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`) |
| Connect with Supabase | activated (dashboard.clerk.com/setup/supabase); Clerk domain `https://careful-iguana-9441.clerk.accounts.dev` added in Supabase → Authentication → Sign In / Providers → **Third-Party Auth** (done 2026-12-11). The domain is not a secret |
| Session token | **Sessions → Customize session token** (dashboard.clerk.com/~/sessions): claim `"email": "{{user.primary_email_address}}"` (added 2026-12-21, development instance; a throwaway user's token showed it beside `role: authenticated`). `claim_captain_invite` compares the invite with it (slice 2.2.5); without it every captain claim fails with hint `email_claim_missing` in the log. **The production instance needs the same claim** (go-live readiness). Before 2026-12-21 the editor was empty (`{}`) as far as we know: nothing was recorded, and `role: authenticated` comes from the Supabase integration (dashboard.clerk.com/setup/supabase), not from this editor. On the production instance, add the claim `"email": "{{user.primary_email_address}}"` and keep anything already in the editor: `email` is the only custom claim we read (`sub`, `fva`, `sts` are Clerk's defaults) |
| Application name | `SkillPinas` in the dashboard (typo; rename to `SkillsPinas` when convenient, cosmetic) |
| Keys | on the **Clerk API keys** page: Developer → API keys shows a different feature ("Enable API keys" for your users, don't enable it); use its banner link **View Clerk API keys**. Publishable `pk_test_…`: share or paste into `.env.local`; secret `sk_test_…`: you paste into `.env.local` only |
| Check | Frontend API domain on the API keys page = domain in Supabase third-party auth, and **not** the other project's |
| Local testing | separate browser profile from the other project (shared `localhost` cookies) |

## Admin accounts (story 1.3)

Two admins from day one (decision 2026-12-09); both exist since 2026-12-13. Each is created by hand with the bootstrap script, which adds the Clerk user (email only, no phone) and the `admin` role row in Supabase together. Run in PowerShell from the repo root:

1. Copy the **secret key** of `skillspinas-dev`: [Supabase → Project Settings → API Keys](https://supabase.com/dashboard/project/bdeqobedyycimdyakvor/settings/api-keys) → Secret keys.
2. Point this shell (only) at the hosted dev database:
   ```powershell
   $env:NEXT_PUBLIC_SUPABASE_URL = "https://bdeqobedyycimdyakvor.supabase.co"
   $env:SUPABASE_SECRET_KEY = Read-Host -MaskInput "Supabase secret key"
   ```
3. Create the admin (asks for their first password twice, at least 15 characters, hidden; same minimum as the Clerk dashboard):
   ```powershell
   npm run admin:create -- --email someone@example.com --name "First Last"
   ```
   For a **helpdesk member** (slice P.2.0, until the admin's invite in P.2.1), add `--role helpdesk`: the same account, with the `helpdesk` role instead of `admin`. They sign in at the same admin login and land on Helpdesk home.
   It prints the Clerk instance and database host it used; check both. The Clerk keys come from `.env.local` (development instance; `--production` is needed for a live key).
4. Close the PowerShell window (the secret key goes with it).
5. Give the admin the email and password in person or by phone, never in the same message (then they can choose their own with "Forgot?" on the admin login, slice 1.5.0). At first sign-in (`/en/admin/login`) they enter an emailed code, set up an authenticator app and save their backup codes.

## Not needed yet

Resend (4 January), Anthropic (P.11), Sentry (before the public launch), map tiles (when a map is added, after the soft launch): set up from playbook section 5 when their phase starts.

## Checklist to hand back to Claude

- [x] Vercel project `skills-pinas` imported; preview deployments work on PRs
- [x] Vercel Protection Bypass for Automation created and saved as GitHub secret `VERCEL_AUTOMATION_BYPASS_SECRET` (story 0.3)
- [x] Vercel's GitHub app on "Only select repositories" (SkillsPinas + the user's other Vercel repos; one shared installation per account)
- [x] Vercel → Settings → Git → `repository_dispatch` Events on
- [ ] Supabase organisation `SkillsPinas` + project `skillspinas-dev` (Singapore); project ref shared; DB password in password manager; access token created (not shared)
- [ ] Clerk application `SkillsPinas` (development instance) with the settings above
- [ ] Supabase third-party auth → Clerk domain added, and it matches the SkillsPinas API keys page
- [ ] Clerk publishable key shared; secret key in `.env.local` only
