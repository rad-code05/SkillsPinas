# Gotchas

Traps we already fell into, so the next session doesn't. Read the section that matches the problem in front of you; this file is not loaded every session. Add a line when something cost more than a few minutes to figure out.

## Git and pull requests
- **Two open PRs that touch the same lines conflict.** PRs no longer edit `CHANGELOG.md` or `docs/decisions.md` (they write `changes/<branch>.md`), and only one PR is open at a time. If a conflict still happens, rebase and keep both sides.
- **After a squash-merge**, a branch built on the merged one must move with `git rebase --onto origin/main <old base sha> <branch>`: the old base commits don't exist on `main`. Better: don't build on an unmerged branch.
- **"Blocked" PR:** branch protection wants the branch up to date with `main`. Ours: `gh pr update-branch <N>`; Dependabot's: comment `@dependabot rebase`. CI then runs again (~15 min).
- **A slice PR never says "Closes #N"**; only the story's last slice does. Check with `gh pr view N --json closingIssuesReferences` (empty for a slice).
- **A main checkout that's in use** (tests or a design check running): do other work in a `git worktree` (`git worktree add ../sp-x -b <branch> origin/main`; for npm, link `node_modules` with `cmd //c "mklink /J node_modules ..\SkillsPinas\node_modules"`), then `git worktree remove`.
- **Local Supabase from a worktree:** the CLI names the local stack after the folder, so `npx supabase status` in `../sp-x` reports "stopped" while the main checkout's stack runs. Use `--workdir <main checkout>` (session-check does).
- **"unable to write symref for HEAD: Permission denied" outside the sandbox too:** VS Code's git extension briefly holds `.git/HEAD` after a branch switch (about 20 `git ls-tree` processes). Wait until no `git` process is left (`Get-Process git`), then retry; never stop them.
- **Git in the sandbox:** `checkout`, `commit` and `push` may fail with "Permission denied" on `.git/config`; rerun them outside the sandbox.
- **gitleaks pre-commit** flags high-entropy test strings: use low-entropy fakes, or one documented `gitleaks:allow` for a truly public value.
- **Agents' temporary files:** the design checker writes `e2e/zz-design-check.spec.ts`; one got committed once (`git add -A`). Stage files by name, and `npm run session:check` warns about tracked temporary files.
- **gitleaks' pre-commit scan says "0 commits scanned" every time; that's normal.** The proof it scanned is "scanned ~N bytes" with N > 0. When git fails inside the container it logs ERR lines, scans 0 bytes, says "no leaks found" and exits 0: that let commits from a `git worktree` through unscanned until 2026-12-17. The hook now mounts the shared git directory in a worktree and blocks the commit on any ERR line.
- **Force-push after a rebase is blocked in auto mode** (2026-12-16). To bring a PR branch up to date, merge `origin/main` into it (`git merge origin/main`); squash-merge gives the same history.

## Vercel
- **A merge can get no production deploy** (seen for `21d1c1f` on 2026-12-16: Vercel never got the push). `npm run session:check` shows the "Vercel" status of `main`; if there is none, redeploy in the dashboard or let the next merge deploy.
- **Never paste `.env.local` values into Vercel.** The build refuses local or secret Supabase values (`src/server/db/deploy-env.ts`).
- **Deployment URLs** (`skills-pinas-<hash>-rad-3547.vercel.app`) are behind Vercel Authentication; the public address is `https://skills-pinas.vercel.app`.
- `get_runtime_logs` on Hobby keeps about one hour.
- **A PR's preview can't run its own new database functions:** previews use the hosted database, which gets a PR's migrations only when db-deploy runs after the merge. Until then a call fails with `PGRST202` (function not found) and the page says "Something went wrong" (seen 2026-12-17 on the 2.2.0 join check). Try such screens on production after the merge and db-deploy, or locally.

## Database (Supabase)
- **`npx supabase db push --remote --dry-run` fails from a laptop** (CLI 3.5 makes a temporary write role without `SUPABASE_DB_PASSWORD`; our token lacks `database_write`). By design: CI's local `db reset` + pgTAP is the check, the deploy log shows what was applied. Never run `--remote` without `--dry-run`.
- **Partial unique indexes can't be deferred:** an official swap deletes first, then inserts, as separate statements in one transaction (a CTE with both runs in no set order).
- **Duplicate-key errors** from the official indexes arrive as `23505` with the index name; turn them into a translated message.
- **pgTAP counts:** a substring search finds more than you think (e.g. "san" in City of Surigao matches 7, Day-asan and Cagutsan too). Query the local database before writing the number.
- **PostgREST image that doesn't exist** on `supabase start`: delete `supabase/.temp/rest-version`.
- **`captain_invites.created_by` has no `on delete`:** a user who made invites can't be deleted (an audit record). e2e deletes the test admin's invites first (`e2e/helpers/invites.ts`). `captain_invites` is granted to nobody but admins through functions, not even `service_role`, so test helpers use the local superuser connection.

## Next.js, Clerk and the app
- **Cache Components keep hidden pages (React `<Activity>`)** with their state and DOM: flow components reset in a `useLayoutEffect` cleanup; element ids come from `useId`. In Playwright, reload after a client navigation.
- **The `next=` return path** keeps the language it was last written in: e2e URL checks allow `%2F(en|tl)`.
- **No inline `style` attributes in app code** (CSP): use Tailwind arbitrary classes.
- **Every `clerk.signOut()` needs a `redirectUrl`** (Clerk's default goes to `/`).
- **The Clerk development instance is shared** by local e2e, previews and production: throwaway `+clerk_test` accounts, emailed test code `424242`, lockout 5 tries / 1 hour. Parallel sign-ins (e2e plus a design check) can make sign-in tests flaky; run one at a time.

- **Clerk invitation `url` carries the ticket as `ticket`** (`…/v1/tickets/accept?ticket=…`, seen 2026-12-18), not `__clerk_ticket` (that name is on the redirect after the accept endpoint). `src/server/auth/clerk.ts` reads both.
- **Pages that use Clerk need the sign-in CSP**: `next.config.ts` lists them (`signInAreas`: admin, join). A page outside the list blocks Clerk's script and every Clerk call waits forever (no error in the UI).
- **Custom sign-up forms need `<div id="clerk-captcha" />`** (bot protection) and e2e needs `setupClerkTestingToken({ page })` before the sign-up.
- **For a pending session, `taskUrls` win over `navigate`** (clerk-js 6.50 `setActive`, read in its source 2026-12-18): with `taskUrls["setup-mfa"]` set on the `ClerkProvider`, `finalize({ navigate })` / `setActive({ navigate })` ignore `navigate` and push to the task URL. A page that runs the task itself (the captain join) gets an `AuthProvider` without `setupPath`, and passes `navigate: () => undefined`.
- **Never call a Clerk method that can navigate inside `startTransition`** (`finalize`, `setActive`, `signOut` with a redirect): `@clerk/nextjs` navigates through `useAwaitablePush`, which waits for its own React transition to end; React entangles it with ours, which waits for Clerk, so both wait for ever (the join's "Getting your sign-in ready…" hang, 2026-12-18; no error, no request after the session touch). Use plain `busy` state, as `AdminSignIn` and `JoinCaptain` do.
- **Setting up an authenticator is not a 2-step login** (`fva[1] = -1`): a session that only set it up (a sign-up, or an admin on a trusted device) has no verified second factor, so RLS (`app.second_factor_verified()`) and `getApplicant()`/`requireRole()` refuse it. The join asks for one fresh code (`session.startVerification({ level: "second_factor" })` + `attemptSecondFactorVerification({ strategy: "totp", code })`, then `session.reload()`): `fva` becomes `[0, 0]`. The admins sign in again instead (`after-setup.ts`).

## Tests and tools
- **e2e:** the local stack must run and `npm run build` must come first; the full suite takes about 8 minutes.
- **Run Semgrep after the last code change**, not before the review fixes: a fix commit in #40 added a `new RegExp(...)` built from a URL value in a test and CI's Semgrep blocked it (rule `detect-non-literal-regexp`, test code too). Use a plain value check instead.
- **Cache Components keep the previous page hidden in the DOM** (React `<Activity>`): `getByText` can match a hidden old copy (strict-mode clash, flaky). Match text that changes per navigation with `.locator("visible=true")` or by role.
- **Vitest on Windows:** use `npm test` (the wrapper fixes the lowercase-drive bug).
- **A short network outage** shows up as `ClerkAPIResponseError: fetch failed` in e2e; check with `curl https://api.github.com` and rerun.
- **No special Unicode punctuation in messages** (non-breaking hyphen U+2011, etc.): the Inter/Poppins subsets from `next/font` lack it, so the browser draws it from a fallback font that collides with the next letter (seen in CI's screenshot of "one‑time", 2026-12-17). Use plain characters, or `whitespace-nowrap` in the component.
- **Screenshot baselines are Linux-only** (`e2e/screenshots.spec.ts`, skipped on Windows). A new or changed screen fails CI's e2e on purpose; Playwright's default mode writes a missing baseline, fails that test and doesn't retry it; CI uploads the folder. Get it with `gh run download <run id> -n screenshots -D <scratch dir>`, look at every image, copy them into `e2e/__screenshots__/` (same names and folders), commit. (`updateSnapshots: "none"` writes nothing at all for a missing baseline: found in review, 2026-12-16.) A changed screen shows its diff in the playwright-report artifact.
- **Screenshots of screens with shared live data** (slice 2.1.1): e2e tests run in parallel against one database, so a list that shows rows other tests make (sent invites, later applications and workers) and today's dates changes every run. Screenshot a stable element instead (`expect(locator).toHaveScreenshot`, e.g. the "New invite" card) and check the list with fit and content assertions.
- **`getByRole("alert")` also matches Next's route announcer** (an empty `role="alert"` div that Next adds to every page): strict mode fails with "resolved to 2 elements" (seen in the join e2e, 2026-12-17). Filter for text: `getByRole("alert").filter({ hasText: /\S/ })`, or by the message. After a `router.refresh()` (e.g. Clerk's `signOut`) the announcer has text too, so also scope it to the page: `getByRole("main").getByRole("alert")` (seen at 360 px, 2026-12-18).
- **e2e cleanup deletes the local rows before the Clerk account** (`try`/`finally`): a Clerk hiccup in `afterEach` used to leave seeded invites behind, which pgTAP's row counts then fail on (2026-12-18). The setup project also removes seeded invites older than an hour (`deleteLeftoverSeededInvites`).
- **Per-IP rate limits in e2e** (join page, slice 2.2.0): the app keys the limit on `x-real-ip`, which only Vercel sets; locally every request has none and shares one bucket, so parallel tests would use up each other's 10 tries. Each join test sends its own made-up IP with `page.setExtraHTTPHeaders({ "x-real-ip": testIp() })` (`e2e/helpers/invites.ts`).
- **An error line that clears on any edit** (the invite form's `dismiss()`): an e2e that changes a field (even re-picking a barangay to read its state) removes the message before the next step can click its link. Act on the message first.
- **Local database shared by pgTAP, e2e and `db reset`:** never run `npx supabase db reset` while Playwright runs (it deletes the throwaway accounts mid-test: seen 2026-12-17), and `rls_users_roles.test.sql` counts every user, so it fails while e2e accounts exist. Run pgTAP when no e2e is running; CI resets first, so it isn't affected.
- **The `db-errors` project** (`e2e/db-errors/`) revokes grants in the local database, so it runs only after desktop and both phones pass. `--no-deps` also skips the Clerk token setup (it then runs in parallel): run it with its dependencies. A crashed run can leave a grant revoked; the next run's setup project repairs it first (or `npx supabase db reset`). A failing screenshot test also skips db-errors for that run.

## Design canvas
- Stage files in `.canvas-sync/project/`, `publish_files` (mode patch, `base_version` = latest), then delete `.canvas-sync/` (run `rm` from the repo root). For a one-line change, `edit_version` needs no staging.
- **The first write is refused once** (guests can open the canvas): send the same call again.
- Don't name a hole like an existing prop or object (`members` drew "[object Object]").
- In Python on Windows, set `PYTHONIOENCODING=utf-8` before printing canvas text.
- **Python on Windows writes CRLF in text mode**: open files with `newline=''` when editing repo files (seen 2026-12-16). `SKILLSPINAS_NOTES.md` is CRLF in the working copy: match its endings.
