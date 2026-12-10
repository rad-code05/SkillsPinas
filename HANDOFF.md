# Handoff — 2026-12-10 (session 4 → 5)

Start of next session: read CLAUDE.md (rules, decisions log, Commands), then this file. Build plan and acceptance criteria: [docs/phases/phase-1-stories.md](docs/phases/phase-1-stories.md). Account values: [docs/setup/accounts.md](docs/setup/accounts.md).

## Done (Phase 1 so far)
- Merged: #16 stories, #17 Vercel config (0.1), #18 Dependabot ignores, #19 static CSP (0.2), #20 ZAP baseline (0.3, issue #9 closed after the first real run), #21 Vercel Security-menu docs + Vercel MCP, #23 no NEXT_LOCALE cookie + COOP/CORP (0.4, #22). Latest ZAP run on a preview: 0 fail, 0 warn.
- Vercel: `repository_dispatch` Events on (Settings → Git), `deployment_status` off; bypass secret saved as GitHub secret `VERCEL_AUTOMATION_BYPASS_SECRET`.
- Supabase: org "Skills Pinas", project `skillspinas-dev`, ref `bdeqobedyycimdyakvor`, Singapore; scoped access token (read-only Project settings, API keys, API key secrets; expires ~2027-03-10).
- GitHub Environment `dev-database` created (deployment branch `main` only) for the Supabase deploy secrets.
- `.env.local` exists (git-ignored) with all Phase 1 variable names; the user fills it. **Claude never reads `.env.local`.** The Supabase CLI reads it automatically.
- Vercel MCP in `.mcp.json` (account-wide `https://mcp.vercel.com`; the per-project URL returns 410), approved in `.claude/settings.local.json`.

## In progress: PR #24 (story 1.1 database baseline, closes #10)
All 10 checks green, including the new "Database: migrations and RLS" (48 pgTAP tests). Before the user merges:
1. User runs `bash scripts/push-ci-secrets.sh` in a **Git Bash** terminal → three `✓ … set (environment dev-database)` lines. Verify with `gh secret list --env dev-database` (names only).
2. User removes `SUPABASE_DB_PASSWORD` from `.env.local` (keeps it in the password manager).
3. Ask the user's OK, then add "Database: migrations and RLS" to the required status checks on `main` (branch protection via `gh api`); update CLAUDE.md/README if wording changes.
4. User squash-merges #24 → `db-deploy.yml` runs and creates the tables on skillspinas-dev. Check the run (`gh run list --workflow db-deploy.yml`).

## Pending with the user
- Vercel MCP sign-in: `/mcp` → vercel → Authenticate. Afterwards list its tools and add the write/deploy/settings tools to a `permissions.deny` list in `.claude/settings.local.json` (account-wide access also sees the user's other project).

## Next stories (in order)
- **1.2 Surigao del Norte places (#11)**: PSGC tables + data migration, plus the `user_roles` scope columns moved here from 1.1 (criterion added to the stories file). Check the latest PSA PSGC publication first.
- 1.3 first admin sign-in (#12): needs the Clerk app (dev instance, Test mode, "Connect with Supabase", keys in `.env.local`); re-check COEP and the 10098 ZAP rule there; add Clerk hosts to the CSP.
- 1.4–1.6 (#13–#15).

## Follow-ups (small, not stories yet)
- `persist-credentials: false` on the older CI jobs (zizmor artipacked).
- Dependabot groups for related majors (next + eslint-config-next, react + types, tailwind pair).
- Propose Supabase MCP (read-only, dev project only) when useful.

## Working notes
- On Windows `npm install` rewrites the lockfile and drops other platforms' packages: regenerate it in a Linux container (command in CLAUDE.md → Commands); fix a broken `node_modules` with `rm -rf node_modules && npm ci`.
- Local Supabase stack uses ports 553xx (the user's other project uses the defaults). Never stop the other project's containers.
- Supabase CLI 3: config is `supabase/config.jsonc`; commands target local unless `--remote`; Claude only ever runs `--remote --dry-run`.
- For dashboard steps, verify menus with the service's MCP/current docs and trust the user's screenshots (menus moved twice this session).
- Give the user short numbered steps; secrets are pasted only into `.env.local` or `gh secret set`, never in chat.
