# SkillsPinas

A web app that helps residents in the Philippines find skilled workers cleared by their barangay. Pilot: Surigao City.

Works in English, Tagalog and Bisaya, on phones first. Built with Next.js, TypeScript, Tailwind CSS and next-intl.

> All rights reserved. This repository is temporarily public; it is not open source.

## Getting started

Needs Node.js 24.

```bash
npm install          # also turns on the secret-scan pre-commit hook
npm run dev          # http://localhost:3000 (redirects to /en)
```

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generate route types, then `tsc --noEmit` |
| `npm test` | Unit tests (Vitest) |
| `npm run e2e` | End-to-end tests (Playwright; desktop, 360 px and 430 px phones). Build first; run `npx playwright install chromium` once |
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
- **Environment variables:** set in Vercel → Project → Settings → Environment Variables, separately for Production, Preview and Development. Test/development keys (e.g. Clerk `pk_test_`/`sk_test_`, the `skillspinas-dev` database) go to Preview and Development; production keys only to Production. A changed variable applies to new deployments only, and `NEXT_PUBLIC_*` values are built into the page, so redeploy after changing them. Locally they go in `.env.local`, never in the repo (`vercel env pull .env.local` fills it from Vercel's Development values).

Account setup: [docs/setup/accounts.md](docs/setup/accounts.md).

- To try a **production** build on a phone, use the Vercel preview (HTTPS). `npm start` opened over a LAN IP (`http://192.168…`) loads no CSS or JS, because the production Content-Security-Policy upgrades every asset to HTTPS. `npm run dev` over a LAN IP works.

## How we work

See [CLAUDE.md](CLAUDE.md): small user stories, one PR each, squash and merge, every PR tested (unit, e2e, security) and documented in [CHANGELOG.md](CHANGELOG.md).

Secrets never go in the repo. Copy `.env.example` to `.env.local` for local settings.
