# Changelog

One line per merged PR, newest first.

## Unreleased

- feat: Surigao del Norte places from PSA PSGC (as of 30 September 2026): regions, provinces, cities/municipalities and barangays tables readable by everyone, generated data migration (1 region, 1 province, 1 city, 20 municipalities, 335 barangays) from a standard-library Python script, role scope (captain → barangay, mayor → city) on `user_roles`, places service with accent-insensitive search, 34 new pgTAP tests; deploy workflow names the missing token permission when the IPv4 pooler is unavailable.
- feat: database baseline: Supabase CLI and local stack, first migration (users, sign-in identities, roles, RLS helpers with 2-step and pending-session checks), 48 pgTAP RLS tests in a new CI job, generated types checked in CI, migrations applied to skillspinas-dev on merge from a `main`-only GitHub Environment, and a helper that copies CI secrets from `.env.local` to GitHub.
- fix: no `NEXT_LOCALE` cookie any more (the language is in the URL) and `Cross-Origin-Opener-Policy` + `Cross-Origin-Resource-Policy` `same-origin` on every route; clears the first ZAP run's warnings. COEP waits for Clerk (story 1.3).
- docs: Vercel Deployment Protection now lives under the project's Security sidebar (paths fixed in README, setup guides and the ZAP error message); Vercel MCP added as a project connector; `repository_dispatch` Events toggle documented (needed for the ZAP scan); CLAUDE.md rule on dashboard steps.
- chore: report-only OWASP ZAP baseline scan of every Vercel preview (`repository_dispatch`, pinned ZAP image, bypass secret only sent to `*.vercel.app`), report kept 7 days, status on the PR commit; accepted findings with reasons in `.zap/rules.tsv`; README "Security checks" section.
- feat: static Content-Security-Policy on every route, built in one place (`src/server/security/csp.ts`, no nonces so pages stay prerendered); unit test pins the production policy, Playwright fails on any CSP violation and checks hydration still runs.
- docs: Phase 1 stories and build plan approved (issues #7–#15, milestone "Phase 1 — Admin & places"); Clerk Test mode added to the setup guides.
- chore: Dependabot ignores TypeScript minor/major updates (typescript-eslint supports TS < 6.1 only) and @types/node major updates (kept in step with the Node 24 pin).
- chore: Vercel production config: functions in Singapore (`sin1`), Node.js pinned to 24.x, deployment notes in the README, CI reads the Node version from `package.json`; tests pin all three.
- docs: reusable applications-setup playbook for setting up any project in shared GitHub, Vercel, Supabase and Clerk accounts (Resend, Anthropic, Sentry later); SkillsPinas account guide trimmed to its own values.
- docs: Phase 1 kickoff (scope, 9 stories in build order, technologies, workflow charts, data and privacy rules) and account setup guide for Clerk, Supabase and Vercel kept separate from another project; Phase 1 decisions added to CLAUDE.md.
- chore: project setup and CI/CD — Next.js 16.5 app with Dusk theme tokens, English/Tagalog/Bisaya routing (next-intl), placeholder home page, Vitest and Playwright tests, GitHub Actions (lint, types, unit, build, e2e, npm audit, gitleaks, Semgrep, CodeQL), Dependabot, secret-scan pre-commit hook, PR and user-story templates. E2E runs in the official Playwright container. Approved roadmap and phase-kickoff rule added to CLAUDE.md.
