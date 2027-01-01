# Checklists: how each step is done

CLAUDE.md has the rules; this file turns them into steps, so none is skipped. Work through the list for the moment you are at, in order. A step that can't be done is said out loud to the user and written down (rule "No gaps" below), never skipped silently.

## No gaps (user, 2026-12-16)

Every gap found anywhere (a criteria check, a review, a failing or weak test, a doc that disagrees with the code, a trap) is written down **the moment it is found**, in the place that keeps it:

| What | Where |
|---|---|
| Small unfinished work, weak test, doc slip | `docs/follow-ups.md`, with the slice or PR that will close it |
| A question only the user can answer | `docs/open-questions.md`, with Claude's recommendation |
| A decision (who decided, why) | the PR's `changes/<branch>.md` |
| A trap that will bite again | `docs/gotchas.md` |
| Real feature work | a GitHub issue (story) after the user approves it |

A gap is closed only when the fix is merged and its line is removed in that same PR. HANDOFF.md never holds the only copy. Every handoff prompt asks the next session to check `docs/follow-ups.md` and `docs/open-questions.md` and plan each open item.

## 1. Start of a session
1. `npm run session:check`; read every WARN.
2. Read `HANDOFF.md` whole (local); then the open items in `docs/follow-ups.md` and `docs/open-questions.md`.
3. Tell the user first if anything is off (CI red, deploy missing, uncommitted work, open PRs, a canvas version we didn't publish).
4. Delete local branches already squash-merged; remove stale worktrees.

## 2. Before code: story and slice
1. The phase kickoff is done (`docs/phases/phase-N.md`) and the story is an approved GitHub issue with acceptance criteria.
2. The canvas shows the screens; the user approved them.
3. Propose the slice list (`X.Y.0`, `X.Y.1`, …), one session each; the user agrees. From then on the list is fixed: a bug or a find in the slice being built is fixed in that slice; a find outside it goes to `docs/follow-ups.md` with a later slice; no new or bigger slice without the user's OK (user, 2026-12-22).
4. Look up every library used in Context7; `npm view <pkg> version` and the 7-day rule before adding or upgrading a package; the user approves new packages.
5. Check `docs/follow-ups.md` for items planned into this slice.
6. Branch from the latest `origin/main` (`git fetch` first), named after the slice.

## 3. While building
1. Test first: a failing test for each criterion or bug, then the code.
2. Business rules in `src/server/`; UI only renders; zod at every boundary; no text in components (en/tl/ceb). Changed or new texts: `npm run translations:sheet` (a new message group needs its screen added to `SECTIONS` in `scripts/translations/review-sheet-lib.mts`, in demo order), and commit `docs/translations/review-sheet.md`; a unit test fails while it is out of date.
3. Database only by migration; RLS on every table; a pgTAP test for each policy and function, per role; regenerate types (Git Bash). Staff writes and logged reads only through `security definer` functions; a new audited table gets its `app.audit_row()` trigger with a value allow-list of non-personal fields, and a pgTAP test that its personal fields are logged by name only; each staff action's audit-log row is tested (plan sections 6 and 7).
4. No personal data in logs, emails or error reports: never phone numbers, IDs, addresses, or message or review text.
5. Keep the slice small; anything found outside its scope → `docs/follow-ups.md` at once.

## 4. Before opening the PR
1. `npm run check`, `npm run build`, local e2e (below; local stack running, one suite at a time), `npx supabase test db`, Semgrep (command in CLAUDE.md, after staging new files: it scans only files git tracks), `npm audit`.
   Local e2e (user, 2026-12-29, from slice 2.3.3):
   - **Shared code touched** (`src/server/auth/`, `src/proxy.ts`, any `layout.tsx`, a message group used on more than one screen, a migration that changes an existing function, policy or grant, `e2e/helpers/`, `playwright.config.ts`): the whole per-PR set, `E2E_SCOPE=pr npm run e2e`.
   - **Otherwise:** the specs of the screens the slice touches on desktop, 360 and 430 (`npx playwright test <specs> --project=desktop --project=phone-360 --project=phone-430`), plus `npx playwright test --project=db-errors`, with its dependencies (it first reruns desktop and 360: slower, but `--no-deps` skips the Clerk token setup and breaks it; docs/gotchas.md).
   - Read `test-results/.last-run.json` after each. CI still runs the whole per-PR set on every push and the merge waits for it; the security checks above never shrink. A CI failure in a spec the local run skipped is fixed in the same PR and its cause goes in docs/gotchas.md, so the shared-code list grows.
   Screenshot baselines (`e2e/screenshots.spec.ts`) don't run on Windows: if the change touches a screen they cover (admin login, home, barangays; or the AdminBar, which is on all of them), delete those baselines in the same push and add a shot for a new key screen, so CI writes fresh images to check (missed in 2.1.0, 2026-12-17; steps in docs/gotchas.md). CI on a PR runs desktop and 360 only: such a branch also gets one full run by hand (Actions → E2E full matrix → Run workflow, on the branch), so the 430 baselines are checked before the merge, not by the next nightly.
2. Run `reviewer` and `design-checker` (every touched screen, all sizes, three languages); fix what they find or record why not.
3. Walk the story's acceptance criteria one by one: evidence for each (file:line, test name). A criterion met differently → a decision line in `changes/<branch>.md`.
4. Update every doc the change touches (CLAUDE.md, README, phase file, runbooks) and add `changes/<branch>.md`; `npm run changes:check`.
5. Stage files by name (never `git add -A` with agents' temporary files around).
6. PR description by the template: what and why, linked story (no "Closes #N" until the story's last slice), how tested, screenshots, both review summaries, risks and follow-ups.
7. One open PR at a time (fold and Dependabot PRs exempt).

## 5. After the user merges
1. Watch main's CI, the production deploy and, with a migration, db-deploy until green; say so.
2. On the story's last slice: tick the issue's criteria with evidence, with a "Changed:" line where it differs, after the user agrees. The story's last PR is the only one with "Closes #N".
3. Delete the merged branch; pull `main`.

## 6. End of a phase
1. Criteria check of every story in the phase (table per story: met / met with a change / not met, with evidence); the user reviews; tick the issues.
2. Demo on production with the user; record the sign-off date in `docs/phases/phase-N-demo.md`.
3. `npm run changes:fold` on a branch from `main` → docs PR.
4. Next phase kickoff (rule 7a): stories, technologies, chart, data and privacy, testing, fit; reviewer on the kickoff docs. Size the stories against the measured pace, not the first estimate (Phase 2: story 2.2 took 6–7 slices against 4; sign-up with 2-step and documents costs about that much).

## 7. Handoff (at 80–85 % of context)
1. `npm run session:check`.
2. Nothing of ours still running (agents, test runs, servers), or say what is and where its output is kept. Work in the session scratchpad is lost: move anything needed to a durable place first.
3. Every gap found this session is in `docs/follow-ups.md` / `docs/open-questions.md` / `changes/` / `docs/gotchas.md`.
4. Write `HANDOFF.md` (about one screen): done, in progress, next step, blocking questions, and the current story's slices planned against done ("2.3: planned 4, done 2, now 5 because …"). The handoff and its next-session prompt add no new slices or plans: only what the user approved; anything new found is a follow-up or an open question.
5. Give the user a detailed, numbered next-session prompt (co-CTO line; what to read; PR checks; the next work in detail; questions; the gaps check).
