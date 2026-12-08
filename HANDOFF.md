# Handoff — 2026-12-08 (session 3 → 4)

Start of next session: read CLAUDE.md (especially "How we work" rule 7a and "Roadmap"), then this file, then SKILLSPINAS_NOTES.md.

## Done
- Repo https://github.com/rad-code05/SkillsPinas (public until ~2026-12-29).
- **PR #2 "chore: project setup and CI/CD"** (closes Issue #1): all 6 checks green; reviewer + design-checker summaries in the PR. Waiting for the user to squash-merge.
- Branch protection on `main`: PR required, 5 checks required, admins included, linear history, squash merge only, merged branches deleted. Approvals = 0 (same GitHub account).
- User decisions: roadmap approved; Tailwind confirmed; mayor stays in Phase 7; the goal is a complete showcase package including AI; every phase starts with a kickoff (rule 7a).

## Next step: Phase 1 kickoff (no code yet)
If PR #2 isn't merged yet, remind the user first; Phase 1 branches start from `main` after the merge.

Run the kickoff with the user, following rule 7a, and save it in `docs/phases/phase-1.md` (outline in `docs/phases/README.md`):
1. **Scope:** Phase 1 "Admin & places" + the Phase 0 remainder (Vercel previews, static CSP, ZAP baseline). Propose the stories in build order, e.g. Vercel + Supabase projects → database baseline (migrations, RLS) → sign-in core (Clerk ↔ Supabase third-party auth, our own user ids and roles, `src/server/auth/`) → two-step + recovery + backup codes → admin sign-in (authenticator only) → Surigao province/city/barangay data → admin's barangay list. Challenge the order where needed.
2. **Technologies:** Clerk (plan needed for MFA, cost), Supabase (Singapore, PostGIS, third-party Clerk auth), Vercel (Hobby vs Pro), Resend if any email is needed, local Supabase stack via the Supabase CLI + Docker Desktop for migrations, RLS tests and a throwaway test database (Docker = dev/CI tool only; app hosting stays on Vercel, no Dockerfile). Check every API and version in Context7 / `npm view` before discussing it.
3. **Workflow chart:** Mermaid diagram of admin sign-in, 2-step setup, recovery, and how the Clerk session reaches Supabase RLS.
4. **Data:** tables, RLS, which personal data is collected.
5. **Accounts the user must create** (Clerk, Supabase, Vercel), and where secrets go (`.env.local`, Vercel/GitHub encrypted settings, never the repo).
Then write the stories as GitHub Issues (label `story`, template), get the user's approval, and build one story per PR.

## Waiting on the user
- Merge PR #2.
- Open questions: CLAUDE.md → "Open questions" (Vercel plan, Clerk SMS price, CSP, per-PR check matrix, translation reviewers, …).

## Gotchas
- Push as rad-code05: the repo-local credential helper uses `gh` (see memory). Commit email = noreply.
- `main` is protected: never push to it; everything goes through a PR.
- CI e2e runs in `mcr.microsoft.com/playwright:v1.65.2-noble` (digest-pinned). When `@playwright/test` is bumped, bump the image tag + digest in `ci.yml` in the same PR.
- Windows: Vitest runs through `scripts/vitest.mjs` (lowercase-drive bug). "Cannot find native binding" → `rm -rf node_modules package-lock.json && npm install`.
- Stale `next start` on a port: stop it with PowerShell `Get-NetTCPConnection -LocalPort <p>` + `Stop-Process`.
