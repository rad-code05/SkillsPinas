# Handoff — 2026-12-08 (session 3)

Start of next session: read CLAUDE.md (especially "Roadmap" and "How we work"), then this file. Read SKILLSPINAS_NOTES.md when writing stories.

## Done
- Repo https://github.com/rad-code05/SkillsPinas (public until ~2026-12-29). `main` = docs + design tooling.
- **PR #2 "chore: project setup and CI/CD"** (branch `chore/project-setup`, closes Issue #1): Next.js 16 + next-intl (en/tl/ceb in the URL), Tailwind Dusk tokens, placeholder home + translated 404, Vitest, Playwright (39 e2e), CI (audit, lint, types, unit, build, e2e, gitleaks, Semgrep, CodeQL), SHA-pinned actions, Dependabot, gitleaks pre-commit hook. Reviewer + design-checker run; findings fixed; summaries in the PR.
- Roadmap approved by the user (CLAUDE.md → Roadmap).

## In progress
- PR #2 CI: the first run's e2e job hung 20 min in `playwright install --with-deps` (Ubuntu apt mirror timing out). Fix pushed: e2e now runs in its own job inside the official `mcr.microsoft.com/playwright:v1.65.2-noble` image (digest-pinned). Confirm the new run is green; if the container job fails on file permissions, revisit `options: --user 1001`.
- Follow-up: when Dependabot bumps `@playwright/test`, bump the image tag + digest in `ci.yml` in the same PR (Dependabot may not do it).
- The user reviews and squash-merges PR #2 once CI is green. Claude never merges.

## Next steps
1. Get PR #2 green.
2. Write the Phase 0 remainder story (Vercel previews, static CSP, ZAP baseline) and the **Phase 1** stories as GitHub Issues (label `story`, template `.github/ISSUE_TEMPLATE/user-story.md`) with acceptance criteria. The user approves them **before any code**.
3. Build one story per branch/PR, following CLAUDE.md rules 1–7 (Context7 first, `npm view` versions, tests, both review agents).

## Waiting on the user
- Branch protection on `main` (require CI, block direct pushes): may Claude turn it on once CI is green?
- Tailwind CSS: confirm on PR #2 review.
- Mayor timing: keep in Phase 7, or earlier if Surigao City hall wants it.
- Other open questions: CLAUDE.md → "Open questions".

## Gotchas
- Push as rad-code05: the repo-local credential helper uses `gh` (see memory). Commit email = noreply.
- Windows: Vitest runs through `scripts/vitest.mjs` (lowercase-drive bug). "Cannot find native binding" → `rm -rf node_modules package-lock.json && npm install`.
- Stale `next start` on a port: stop it with PowerShell `Get-NetTCPConnection -LocalPort <p>` + `Stop-Process`.
