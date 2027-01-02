# SkillsPinas

A web app that helps people in the Philippines find nearby skilled workers, message them and review them. Workers are verified by the SkillsPinas helpdesk from a barangay clearance and a valid ID. Soft launch (closed, test data): 19 January 2027.

Works in English, Tagalog and Bisaya, on phones first. Built with Next.js, TypeScript, Tailwind CSS and next-intl.

> All rights reserved. This repository is temporarily public; it is not open source.

## Getting started

Needs Node.js 24.

```bash
npm install          # also turns on the secret-scan pre-commit hook
npm run dev          # http://localhost:3000 (redirects to /en)
```

**Local database** (needs Docker Desktop running): `npx supabase db start`, then `npx supabase db reset` to build it from `supabase/migrations/`, and `npx supabase test db` for the row-level security tests. It runs on ports 553xx, so another project's Supabase stack can run at the same time. See CLAUDE.md → Commands.

**Secrets:** copy `.env.example` to `.env.local` (git-ignored) and fill it in; never paste values in chat or commit them.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generate route types, then `tsc --noEmit` |
| `npm test` | Unit tests (Vitest) |
| `npm run e2e` | End-to-end tests (Playwright; desktop, 360 px and 430 px phones; `E2E_SCOPE=pr` runs CI's per-PR set, desktop and 360). Build first; run `npx playwright install chromium` once |
| `npm run check` | Lint + types + unit tests |

## Project layout

| Path | What |
|---|---|
| `src/app/[locale]/` | Pages, one route tree per language (`en`, `tl`, `ceb`) |
| `src/i18n/` | Language routing and message loading |
| `messages/` | All user-facing text, one file per language |
| `src/components/` | Shared UI |
| `e2e/` | Playwright tests |
| `design/` | Brand art generators and design-canvas tooling (not app code) |

## Deployments

Hosted on Vercel (project `skills-pinas`). Functions run in Singapore (`sin1`, set in `vercel.json`) on Node.js 24 (`engines` in `package.json`).

- **Pull requests:** every push to a PR branch gets a preview deployment; the Vercel bot posts the link on the PR. Previews need a Vercel login with access to the project.
- **Production:** every merge to `main` deploys to production. The production domain is public; each deployment's own URL (production ones included) stays behind Vercel Authentication (Standard Protection).
- **Environment variables:** set in Vercel → Project → Settings → Environment Variables, separately for Production, Preview and Development. Test/development keys (e.g. Clerk `pk_test_`/`sk_test_`, the `skillspinas-dev` database) go to Preview and Development, and to Production too until production keys exist at pilot readiness (a Vercel build fails without the Clerk key); production keys only to Production. Type: **Secret** for secret keys, **Config** for `NEXT_PUBLIC_*` values (they reach the browser anyway). A changed variable applies to new deployments only, and `NEXT_PUBLIC_*` values are built into the page, so redeploy after changing them. Locally they go in `.env.local`, never in the repo (don't run `vercel env pull .env.local`: it overwrites the whole file, including the CI values kept there; pull into another file such as `.env.vercel.local` and copy what you need).

- To try a **production** build on a phone, use the Vercel preview (HTTPS). `npm start` opened over a LAN IP (`http://192.168…`) loads no CSS or JS, because the production Content-Security-Policy upgrades every asset to HTTPS. `npm run dev` over a LAN IP works.

Account setup: [docs/setup/accounts.md](docs/setup/accounts.md). How the services connect, which environment uses which database and Clerk instance, and where each secret lives: [docs/architecture.md](docs/architecture.md).

## Security checks

- **On every PR (required, in CI):** `npm audit` (a high or critical vulnerability fails), gitleaks secret scan (also a local pre-commit hook), Semgrep, CodeQL (while the repo is public), the Playwright check that no page breaks the Content-Security-Policy, and "Database: migrations and RLS" (fresh database from the migrations, pgTAP row-level security tests, generated types up to date).
- **On every preview deployment (report-only):** an OWASP ZAP baseline scan ([.github/workflows/zap.yml](.github/workflows/zap.yml)). It visits the preview like a browser and reports weak headers, cookies and information leaks; it doesn't attack the site. It runs after Vercel says the preview is ready, so it appears a little after the CI checks. Look for **"ZAP baseline (report-only)"** in the PR's checks (never required), or in the **Actions** tab.
  - **Read the result:** the status shows how many FAIL/WARN findings are left after [.zap/rules.tsv](.zap/rules.tsv). Open the run: the summary lists them, then the full report (which also shows the accepted ones). The HTML report is the `zap-report-<sha>` artifact (kept 7 days). While the repo is public, anyone can read run summaries and artifacts.
  - **WARN** = look at it: fix it, or accept it in `.zap/rules.tsv` as INFO with a reason (and a decisions-log line when it's a real trade-off).
  - **A red "error" status never blocks a merge.** It means the scan didn't run: secret missing or wrong, the commit isn't a branch head in this repo (a fork, or a newer push), or ZAP failed. The description says which.
  - It needs the GitHub secret `VERCEL_AUTOMATION_BYPASS_SECRET` (Vercel → project → **Security** (sidebar) → Access → **Deployment Protection** → Protection Bypass for Automation) to get past the preview login. The workflow and rules always come from `main`, so a PR can't change its own scan. The secret goes only to previews of this repo's own branches; if you ever authorize a fork's deployment, rotate the secret afterwards anyway.
  - **Update ZAP:** `docker buildx imagetools inspect ghcr.io/zaproxy/zaproxy:stable`, then copy the digest into `ZAP_IMAGE` in the workflow (Dependabot can't see it). Check monthly or when ZAP releases.
  - It becomes a required check once tuned (target: before the public launch).

## How we work

See [CLAUDE.md](CLAUDE.md): small user stories, one PR each, squash and merge, every PR tested (unit, e2e, security) and documented: each PR adds one file to [changes/](changes/README.md), folded into [CHANGELOG.md](CHANGELOG.md) at the end of each phase. Start a session with `npm run session:check`.

Secrets never go in the repo. Copy `.env.example` to `.env.local` for local settings.
