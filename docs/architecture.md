# Architecture

How the parts of SkillsPinas connect, which environment uses which services, where each secret lives (by name, never its value) and what happens on a pull request and on a merge.

This page doesn't repeat the rules or settings kept elsewhere:
- rules, stack, versions and decisions: [CLAUDE.md](../CLAUDE.md);
- account settings and dashboard values: [docs/setup/accounts.md](setup/accounts.md);
- commands, deployments and security checks: [README.md](../README.md);
- the plan and timeline: [docs/roadmap.md](roadmap.md) and [docs/phases/phase-pivot.md](phases/phase-pivot.md) (data model, RLS per role, audit log).

## How the parts connect

```mermaid
flowchart LR
  user["Browser<br/>(phone or laptop)"]
  dns["skillspinas.com<br/>GoDaddy DNS<br/>(not connected yet)"]

  subgraph vercel["Vercel · project skills-pinas · functions in sin1"]
    proxy["proxy.ts<br/>language routing;<br/>Clerk on the staff areas only<br/>(/{locale}/admin/*, /{locale}/helpdesk/*)"]
    app["Next.js app<br/>pages, Server Actions,<br/>src/server services;<br/>CSP and security headers<br/>from next.config.ts"]
  end

  clerk["Clerk<br/>sign-in, 2-step,<br/>session token"]

  subgraph supabase["Supabase · skillspinas-dev · Singapore"]
    pg["Postgres + RLS<br/>Clerk as third-party auth"]
    storage["Storage<br/>no bucket until P.3<br/>(worker documents)"]
  end

  subgraph gh["GitHub · rad-code05/SkillsPinas"]
    ci["CI and CodeQL<br/>on every PR and on main"]
    dbdeploy["db-deploy.yml<br/>migrations on merge"]
    cleanup["cleanup.yml<br/>daily: events older<br/>than 13 months"]
    zap["zap.yml<br/>ZAP scan of previews"]
  end

  resend["Resend · email<br/>(later)"]
  sentry["Sentry · errors<br/>(later)"]

  user -. HTTPS .-> dns -.-> proxy
  user -- "HTTPS (*.vercel.app)" --> proxy
  proxy --> app
  user -- "sign-in screens<br/>call Clerk directly" --> clerk
  app -- "check session" --> clerk
  app -- "queries carry the<br/>Clerk session token" --> pg
  pg -- "trusts tokens signed by<br/>the Clerk dev instance" --> clerk
  gh -- "push: Vercel's GitHub app" --> vercel
  vercel -- "repository_dispatch:<br/>preview ready" --> zap
  zap -- "scan the preview" --> proxy
  dbdeploy -- "supabase db push" --> pg
  app -.-> resend
  app -.-> sentry
```

- **Sign-in:** our sign-in screens use Clerk's browser SDK; Clerk issues a session token. The server reads it only in `src/server/auth/` and in the proxy (`src/proxy.ts`, which runs `clerkMiddleware` on the staff areas, `/admin` and `/helpdesk`); see the rule "Sign-in is swappable" in CLAUDE.md.
- **Data:** the server talks to Supabase with the signed-in person's own token (a per-user client, `src/server/db/supabase.ts`), so row-level security decides what each role sees. The app never holds a Supabase secret key.
- **Clerk runs only on the staff pages (`/admin`, `/helpdesk`):** public pages load no Clerk script (decision 2026-12-11).
- **Dashed lines are not built yet:** the domain (DNS still points at GoDaddy parking), Resend (from 4 January 2027, with the domain) and Sentry (before the public launch).

## Environments

| | Local | CI (GitHub Actions) | Vercel preview | Vercel production |
|---|---|---|---|---|
| **When** | `npm run dev`, `npm run e2e` on a laptop | every PR and every push to `main` | every push to a PR branch | every merge to `main` |
| **URL** | `http://localhost:3000` | none (tests run against the build on the runner) | `skills-pinas-<hash>-rad-3547.vercel.app`, link posted by the Vercel bot on the PR; behind Vercel Authentication | `https://skills-pinas.vercel.app` (public); `skillspinas.com` once DNS is connected |
| **Supabase** | local stack in Docker (ports 553xx) | local stack started on the runner | `skillspinas-dev` (shared with production) | `skillspinas-dev` |
| **Clerk** | development instance | development instance, test mode (`+clerk_test` accounts) | development instance | development instance (production instance after the domain on 4 January 2027, at the latest in P.10) |
| **How migrations get there** | `npx supabase db reset` (all migrations + seed) | rebuilt from scratch in each run ("Database: migrations and RLS" job, and the e2e job's `supabase start`) | they don't: previews use whatever `main` has already applied | `db-deploy.yml` runs `supabase db push` after a merge that touches `supabase/migrations/` (or run by hand from the Actions tab, on `main` only) |
| **Build check on Supabase values** | none | none (it uses the local stack on purpose) | fails on missing, local-stack, http, non-`supabase.co`, secret or legacy JWT Supabase values (`src/server/db/deploy-env.ts`); any Vercel build also fails without a valid Clerk key (`next.config.ts`) | same |

**Watch out:** previews and production share one database, and migrations reach it only after a merge.
- A PR that adds a migration has a preview running against the **old** schema. Test a migration locally and in CI, not on the preview.
- After a merge, the production deploy and `db-deploy` run side by side: new code can go live a little before its migration (or after a failed one), and a merged migration changes the schema under every open preview. Keep migrations backward-compatible with the code already running (add first, remove in a later PR), and check the db-deploy run after each merge.

## Where secrets live

Names only. Public-by-design values (publishable keys, the Supabase URL, the Clerk domain) are listed too, because they live in the same places.

| Name | `.env.local` | Vercel (Preview + Production) | GitHub repo secrets | GitHub Dependabot secrets | GitHub Environment `dev-database` | Password manager |
|---|---|---|---|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | ✓ | ✓ | ✓ (e2e build and tests) | ✓ | | |
| `CLERK_SECRET_KEY` | ✓ | ✓ (Sensitive) | ✓ (e2e tests) | ✓ | | |
| `RESEND_API_KEY`, `EMAIL_TRANSPORT`, `EMAIL_FROM` (email, story 2.1) | unset (the fake outbox) | from 4 January, set by the user ([domain-and-email.md](setup/domain-and-email.md)); the key Sensitive | (unset: the fake outbox) | | | ✓ (the key) |
| `ADMIN_NOTIFY_EMAIL` (the admins' shared inbox for "New application to check", slice 2.2.3; not a secret) | optional (unset: applications are still sent, the log says `admin_notify_email_missing`) | from 4 January, set by the user with the email settings | (set by `playwright.config.ts` for e2e) | | | |
| `NEXT_PUBLIC_SUPABASE_URL` | ✓ (local stack) | ✓ (`skillspinas-dev`) | (CI reads the local stack's) | | | |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ✓ (local stack) | ✓ (`skillspinas-dev`) | (CI reads the local stack's) | | | |
| `SUPABASE_ACCESS_TOKEN` | ✓ (to run `push-ci-secrets.sh`) | | | | ✓ | |
| `SUPABASE_PROJECT_ID` | ✓ | | | | ✓ | |
| `SUPABASE_DB_PASSWORD` | only while running `push-ci-secrets.sh`, then removed | | | | ✓ | ✓ |
| `SUPABASE_SECRET_KEY` (hosted) | **never** | **never** | | | ✓ (its own key named `cleanup`, for `cleanup.yml` only; slice 2.2.2) | typed into the shell for `npm run admin:create` only, with the hosted `NEXT_PUBLIC_SUPABASE_URL` set in that shell ([accounts.md](setup/accounts.md#admin-accounts-story-13)) |
| Clerk domain (public) | in `supabase/config.jsonc` (local stack and CI) | | | | | Supabase dashboard → Authentication → Third-Party Auth (hosted) |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | | (created in Vercel → project → Security → Access → Deployment Protection → Protection Bypass for Automation) | ✓ (ZAP scan) | | | |

- `dev-database` may be used by `main` only, so no PR workflow can read the database password, the cleanup's secret key, or push migrations.
- The daily cleanup (`cleanup.yml`, 02:00 Philippine time) deletes product events older than 13 months (`cleanup_daily()`, since slice P.1.1; the proof-of-office files and join-code tries it deleted went with the captain app). It holds a secret key, which the app never does (decision 2026-12-19): P.3 brings back the deletion of unfinished uploads, which only the Storage API can do. Its script runs in CI against the local stack (`scripts/cleanup/daily.test.sh`).
- No page uploads files today. P.3's worker documents (barangay clearance and valid ID) go from the browser straight to a private Storage bucket through a signed upload URL made with the worker's own session, never through Vercel (the pattern of the archived proof-of-office upload), with the Supabase host in that page's `connect-src` only. Staff open them through `open_worker_document()` (logged, 5-minute link; P.4). Until P.3 no page's CSP allows Supabase.
- The local stack's own keys are well-known defaults; CI and Playwright read them from `npx supabase status`, never from a secret.
- e2e tests create and delete their own throwaway accounts, so there is no test admin secret anywhere (decision 2026-12-11).
- How to copy secrets to GitHub: `bash scripts/push-ci-secrets.sh` (CLAUDE.md "Commands").

## On a pull request

1. **CI** (`ci.yml`), all required for the merge:
   - lint, types, unit tests, build and `npm audit`;
   - end-to-end tests (Playwright) against the local Supabase stack and the Clerk development instance, desktop and phone 360 only (`E2E_SCOPE=pr`, about 23 minutes; main pushes the same). The full matrix (phone 430 too) runs in its own workflow, `e2e-full.yml` ("E2E full matrix", never required, so it can't stand in for a CI check): nightly on `main` at 02:30 Philippine time, and by hand (Actions → E2E full matrix → Run workflow) before a demo or on a branch that changes a screen with screenshot baselines; `npm run session:check` shows the last nightly run;
   - gitleaks secret scan;
   - Semgrep;
   - "Database: migrations and RLS": migrations from scratch, pgTAP tests, generated types up to date.
2. **CodeQL** (`codeql.yml`), required while the repo is public. It also runs weekly on `main`.
3. **Vercel preview:** Vercel's GitHub app builds the branch and posts the link on the PR.
4. **ZAP baseline** (`zap.yml`), report-only: when the preview is ready, Vercel sends a `repository_dispatch` and the scan runs with `main`'s workflow and rules. It shows in the PR's checks as "ZAP baseline (report-only)", never required.
5. The user reviews and **squash-merges**. Claude never merges.

## On a merge to `main`

1. **CI and CodeQL** run again on `main`.
2. **Vercel production deploy** of the merged commit to `https://skills-pinas.vercel.app`. The build fails if the Clerk key or the Supabase values are missing or wrong (`next.config.ts`).
3. **db-deploy** (`db-deploy.yml`), only when `supabase/migrations/` changed: it applies the new migrations to `skillspinas-dev` in the `dev-database` environment, one run at a time. The run log shows what it applied.

If a merge gets no production deployment (no "Vercel" status on the commit; seen once, for `21d1c1f` on 2026-12-16), the next merge deploys `main` with every change before it, or the user redeploys in the Vercel dashboard.
