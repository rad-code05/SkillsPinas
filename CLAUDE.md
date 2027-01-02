# SkillsPinas — CLAUDE.md

A web app that helps people in the Philippines find nearby skilled workers, message them and review them. Workers are verified by the SkillsPinas helpdesk from a barangay clearance and a valid ID (the pivot of 2026-12-31; the old captain-and-mayor product is kept in the `archive/barangay-v1` tag).
Plan, roles, data model and workflows: [docs/phases/phase-pivot.md](docs/phases/phase-pivot.md). Design: [SKILLSPINAS_NOTES.md](SKILLSPINAS_NOTES.md) (110-artboard design canvas, link inside).

Keep this file current: update it in the same change whenever a command, folder or rule changes. It is loaded in full every session, so keep it to rules and facts used in most sessions; the rest is read when needed:

- **Start of a session:** `npm run session:check` (git, open PRs, CI and production deploy of `main`, db-deploy, Docker and the local stack), then the local `HANDOFF.md` if there is one.
- [docs/decisions.md](docs/decisions.md) plus [changes/](changes/README.md): every decision, with its reason. Read before changing anything a decision covers.
- [docs/open-questions.md](docs/open-questions.md): questions waiting for the user.
- [docs/gotchas.md](docs/gotchas.md): traps already hit (git, Vercel, Supabase, Clerk, tests, canvas).
- [docs/follow-ups.md](docs/follow-ups.md): small unfinished work that isn't a story yet.
- [docs/checklists.md](docs/checklists.md): the steps for each moment (session start, slice start, before the PR, after a merge, phase end, handoff). Work through the one you are at.
- [docs/design-canvas.md](docs/design-canvas.md): how to read and edit the design canvas.
- [docs/architecture.md](docs/architecture.md), [docs/roadmap.md](docs/roadmap.md), [docs/setup/accounts.md](docs/setup/accounts.md).

## Roles on this project

Claude acts as **co-CTO**: challenge decisions, correct the user when something is wrong or costly, and recommend a better option with the reason. The user makes the final call; agreed changes are recorded as decisions (rule 7).

## How we work (non-negotiable)

1. **Clarify before building.** Agree the design, workflow and approach for a feature before writing code. Ask when unsure; don't guess.
2. **Latest docs, always.** Before writing code that uses a library (Next.js, Clerk, Supabase, Resend, Playwright, etc.) or answering a question about one, look it up in Context7. Don't write library code from memory. Before adding or upgrading a package, check its latest version with `npm view <pkg> version`. For dashboard steps (Vercel, Supabase, Clerk, GitHub), use the service's own connector (MCP) when there is one, since docs indexes lag behind UI changes; if a screenshot from the user shows a different menu, trust the screenshot and fix our docs in the current PR (or the next one if none is open).
3. **Every build is tested.** No feature is done until all of these pass:
   - Unit tests (Vitest)
   - Playwright end-to-end tests for the affected workflow
   - Security checks: dependency audit, static analysis, secret scan
4. **Independent review, two agents.** After each build, before opening the PR, run both and fix what they find (or record why not). Put both summaries in the PR description.
   - `reviewer` ([.claude/agents/reviewer.md](.claude/agents/reviewer.md)): code, workflow, tests, security.
   - `design-checker` ([.claude/agents/design-checker.md](.claude/agents/design-checker.md)): screenshots every touched screen on all target sizes and languages; checks icons, fit and match with the design canvas.
5. **Git flow.** One feature branch per piece of work. Claude opens the pull request; the user reviews and merges with **squash and merge**. Claude never merges. CI on GitHub Actions must be green before merge.
6. **Agile, with proper engineering.** Work is a backlog of small user stories (GitHub Issues), each with acceptance criteria. Each story is split into numbered **slices** (`1.4.0`, `1.4.1`, …), each sized to fit one session: one slice → one branch → one PR; the last slice's PR closes the story. Claude proposes the slice list at the start of a story; when slicing adds nothing (a small story), Claude says so and the user decides. **The approved slice list is fixed** (user, 2026-12-22): a bug or a find in the slice being built (its review, design check or tests) is fixed in that slice; a find outside it goes to `docs/follow-ups.md` with a later slice. No new or bigger slice without the user's OK. A handoff never adds slices or plans; it records the story's slices planned against done. A story is done only when the checks in 3 and 4 pass and it is documented (rule 7).
7a. **Phase kickoff before any code.** Each phase starts with a detailed discussion with the user: (a) what we build, story by story, for which role; (b) the technologies and services used, with versions checked in Context7/npm; (c) a workflow chart (Mermaid) of the screens, data and role hand-offs. Then the stories go into GitHub Issues with acceptance criteria, the user approves them, and we build one feature at a time. The kickoff notes and chart are saved in `docs/phases/phase-N.md`.
7. **Every PR is documented.** The PR description follows the template: what and why, linked story, how it was tested, screenshots for UI changes, both review summaries, risks and follow-ups. The same PR updates any docs it changes (CLAUDE.md, README, open questions) and adds **one file** `changes/<branch>.md` with its changelog line and any decisions ([changes/README.md](changes/README.md)); it never edits `CHANGELOG.md` or `docs/decisions.md` directly. `npm run changes:fold` moves them there at the end of each phase.
7b. **One open PR at a time, always on `main`.** Start a branch from the latest `origin/main`, never from another unmerged branch; open the next PR after the user merges the previous one (work can continue locally meanwhile). Reason: open PRs that touch the same files have to be rebased after every merge. Exempt: Dependabot PRs and the end-of-phase fold PR (`npm run changes:fold`); neither needs its own `changes/` file.
8. **Session handoff only near the context limit.** Not after every PR. When the session reaches 80–85% of context: run `npm run session:check`, make sure nothing of ours is still running (agents, test runs, servers) or say what is, then write `HANDOFF.md`, a **local, git-ignored** file of about one screen: what's done, what's in progress (branches, PRs, running work), the next step and blocking questions. Lasting traps go in `docs/gotchas.md`, questions in `docs/open-questions.md`, decisions in `changes/<branch>.md`, unfinished work that isn't a story yet in `docs/follow-ups.md` (never only in HANDOFF.md: it isn't kept). Start the next session with `npm run session:check`, then HANDOFF.md.
9. **Secrets never go in the repo.** Use `.env.local` (git-ignored) and Vercel/GitHub encrypted settings.
10. **No gaps** (user, 2026-12-16). Every gap found (criteria check, review, weak test, doc that disagrees with the code, trap) is written down the moment it is found: `docs/follow-ups.md` with the slice that closes it, `docs/open-questions.md`, `changes/<branch>.md` or `docs/gotchas.md` ([checklists](docs/checklists.md#no-gaps-user-2026-12-16)). A gap is closed only when its fix merges and its line goes in the same PR. Every handoff prompt asks the next session to check those lists.

## Engineering principles

**Design and scope**
- Small, vertical slices: each PR delivers one working piece of a workflow, end to end, behind tests.
- Keep it simple. No abstraction until the second real use; no speculative features.
- Make decisions explicit: every significant choice gets a line in `changes/<branch>.md` (folded into [docs/decisions.md](docs/decisions.md)).

**Code**
- TypeScript strict mode; no `any` without a comment saying why.
- Validate every input at the boundary (forms, API routes, webhooks) with a schema; trust nothing from the client.
- One place for each rule: business logic in `src/server/` services, UI only renders.
- Clear names over comments; comments explain *why*, not *what*.
- Handle errors on purpose: users see a helpful message, logs get the detail, nothing fails silently.

**Testing**
- Write the test with the code, not after. A bug fix starts with a test that fails.
- Unit tests for services and rules; Playwright for each role's workflow on desktop and a phone size.
- Tests are deterministic: no real SMS, email or AI calls in tests; use fakes.

**Security (OWASP Top 10 as the checklist)**
- Least privilege: row-level security on every table; each role sees only its scope.
- Admin and helpdesk always use two-step sign-in with an authenticator app.
- Uploaded files (barangay clearance, valid ID, photos) are type- and size-checked and stored privately.
- Rate-limit sign-in, SMS, posting and AI endpoints (per user, per phone number and per IP).
- Personal data (phone numbers, IDs, addresses) handled per the Philippine Data Privacy Act: collect only what's needed, never log it.
- Dependencies kept current; a high or critical vulnerability blocks merge.

**Delivery**
- Trunk-based: short-lived branches, squash-merged into `main`.
- Every PR gets a Vercel preview deploy; `main` deploys to production.
- Database changes only through versioned migrations, never by hand in the dashboard.
- Conventional commit titles (`feat:`, `fix:`, `chore:`, `test:`, `docs:`).

**Quality bar for users**
- Accessible: real buttons, labels, keyboard use, 4.5:1 text contrast.
- Fast on cheap phones and slow mobile data: small pages, lazy-load maps and images.
- Every screen works in English, Tagalog and Bisaya.

**Operations**
- Error tracking with Sentry, added in a later slice (before the public launch): app errors plus failed or slow AI calls. Never send personal data (phone numbers, IDs, addresses, message text) to Sentry.
- Back up the database; know how to restore it.

## Design: "Dusk" theme (approved 2026-12-08)

Reference artboards on the canvas: `ThemeDusk` (sign-in sample, desktop), `m-ThemeDusk` (phones), `Logo` (logo sheet), in row "0 · Theme sample" at the top. **Restyle progress:** whole canvas restyled to Dusk on 2026-12-08 (start screens approved by user; app screens, shared Header/AdminBar/Assistant, all `m-*` frames, `m-Devices` and `Mobile` published as version `1796723223-2d5f`; ThemeDusk header switched to icon + wordmark in `1796723700-3741`; Main hero given the dusk sky + skyline in `1796724265-eac6`). App pages = light surface (`#F6F8F7`, white cards) under a night header.

- Fonts: **Poppins** 500/600/700 (headings, wordmark, buttons, small caps labels) and **Inter** 400/500/600 (body, form fields). Loaded with `next/font`.
- Colours:
  | Token | Hex | Use |
  |---|---|---|
  | night | `#0B2B36` | dark backgrounds, header, primary text on coral |
  | teal-2 / teal-3 | `#11495A` / `#1E6D79` | sky gradient middle |
  | sunset-1 / sunset-2 | `#D98C72` / `#F3B489` | sky gradient horizon |
  | coral | `#FF7A59` | primary buttons (text `#0B2B36`, 5.8:1), accent dot, active tab bar (not the focus ring: see decision 2026-12-14) |
  | coral-dark | `#C4492B` | link hover on white (4.8:1) |
  | sun | `#FFC14D` (dark bg) / `#E8A21A` (light bg) | logo sun, lit windows `#FFC978` |
  | ink | `#0E1A1F` | text on white |
  | muted | `#4F5D63` | secondary text on white (6.8:1) |
  | mist | `#CFE6EA` | secondary text on dark (7.6:1) |
  | surface / field / border | `#FFFFFF` / `#F6F8F7` / `#D7E0E2` (fields `#C9D5D8`) | cards, inputs, dividers |
  | error | `#B3261E` | error text and borders |
- Style: wordmark `skillspinas.` lowercase Poppins 600 with a coral dot; headings end with a coral full stop; small labels in uppercase Poppins 500, letter-spacing .24–.28em; thin 1 px white line accents; pill buttons (radius 999), cards radius 20, inputs radius 12, 48–52 px tall.
- Hero background: dusk sky gradient + drawn skyline (Mayon volcano with smoke, low hills, 7 centre buildings with 2 bahay kubo between them each flanked by 2 coconut palms, 3 shorter buildings each side, palm groves at both edges, water). Pure inline SVG, no image files. Generated by [design/brand/scene.js](design/brand/scene.js). Palms stay shorter than the tallest buildings. The SVG uses viewBox `0 50 1440 210` with `xMidYMax slice` and height `max(150px, 14.6cqi)`, so its height follows the width: wide screens never slice the top off, narrow screens only trim the sides. The section above it needs bottom padding of at least that height (Main: `max(240px, calc(14.6cqi + 30px))`). The app's sky pages (`SkyShell`) use `vw` where the canvas uses `cqi` (the page is the container; `vw` includes the scrollbar, 1–2 px).
- Logo: 7 neighbours (2 women, 5 men) in two rows carry a three-quarter-view bahay kubo on two bamboo poles under the eight-rayed Philippine sun. Full mark ≥ 60 px only (splash, sign-in hero, about, print); app headers use icon + wordmark; below 60 px use the icon (sun + hut on a rounded `#0B2B36` tile) for app icon / favicon. Generated by [design/brand/logo.js](design/brand/logo.js) (`mark({theme:'dark'|'light'})`, `icon()`).
- Icons: one inline-SVG stroke icon set across the app; no emoji as icons.
- Phone sizes we must fit (CSS px): 360×780, 360×800, 375×667, 384×824, 393×852, 412×915, 430×932, 440×956. Plus tablet 768×1024, laptop 1280×800, desktop 1440×900 (design width).
- Playwright screenshot tests (`toHaveScreenshot`) cover key screens at these sizes so layout regressions fail CI.

## Roadmap (pivot approved 2026-12-31)

Before any code in a story, its acceptance criteria are in a GitHub issue the user approved; each story is sliced at its start (rule 6). **Soft launch on 19 January 2027** (closed, test data, SAMPLE documents only); the presentation on 29 January; the public launch after the lawyer's answers. Dates, capacity (21 slices left on 2 January against about 17.6 of room) and the cut order (decided on 12 January): [docs/roadmap.md](docs/roadmap.md); the detail: [docs/phases/phase-pivot.md](docs/phases/phase-pivot.md).

| Story | Serves | Contents | Issue |
|---|---|---|---|
| P.1 Archive and clean up | Admin, team | Archive tag; captain and mayor app removed; database cleanup, audit log and events; docs | #76 |
| P.2 Helpdesk accounts | Admin, helpdesk | Admin invites, lists, disables and removes helpdesk members; helpdesk signs in (authenticator only) to Helpdesk home | #77 |
| P.3 Worker sign-up and documents | Worker | Email sign-up with 2-step, barangay, skills, mobile (admin only); barangay clearance and valid ID; status page | #78 |
| P.4 Helpdesk verification | Helpdesk | Queue; worker page with documents (5-minute links, logged); verify, return, reject; suspend | #79 |
| P.5 Centre points, public profiles, home, worker home | Visitor, worker | Barangay centre points; Profile, Skills, Places pages; Main (home); WorkerHome | #80 |
| P.6 User sign-up and search | User | Sign-up with 2-step and home barangay; profile and settings; GetHelp (skill, distance, rating) | #81 |
| P.7 Messages | User, worker | Conversations, unread marks, email notice without the text; block and report | #82 |
| P.8 Reviews and moderation | User, helpdesk | Reviews after the worker replied; hide and restore with a reason | #83 |
| P.9 Admin editing and Reports | Admin | Edit any record through logged services; Reports (audit log, event counts) | #84 |
| P.10 Soft-launch readiness | Everyone | Test data, testers' accounts, About/Privacy/Terms drafts, production run-through | #85 |

After the soft launch, first **P.16 job posts, quotes and bookings** (#91; 6 slices, from about 20 January; [docs/phases/phase-jobs.md](docs/phases/phase-jobs.md)); then P.11 admin AI, reports and exports; P.12 user AI; P.13 subscriptions and payments; P.14 SMS and mobile sign-up; P.15 Android and iOS.

## Connectors (MCP)

Vercel is in [.mcp.json](.mcp.json). It uses the account-wide address `https://mcp.vercel.com`: the documented project address (`/<team>/<project>`) returned HTTP 410 on 2026-12-10, so it can also see the user's other project. Never touch other projects; Vercel's write tools are blocked in each person's `.claude/settings.local.json` deny list. Context7 comes from claude.ai. Each person approves and signs in once with `/mcp` (OAuth, no keys in the repo). Connectors are for reading by default: any write action through one (deploy, settings change, data change) needs the user's explicit go-ahead.

| Connector | Use | Status |
|---|---|---|
| Vercel MCP `https://mcp.vercel.com` | current Vercel docs, project settings, deployments, build and runtime logs | added 2026-12-09; the claude.ai Vercel connector also works; write tools denied locally for both (2026-12-10) |
| Context7 (claude.ai connector) | library docs before writing code | in use |
| Supabase MCP | schema, logs, advisors; **read-only and dev project only** (changes go through migrations) | propose at story 1.1 |

## Stack

Status: **agreed** = decided; **proposed** = waiting for sign-off. Versions = latest on npm when checked (2026-12-07); re-check at setup.

| Area | Choice | Version | Status |
|---|---|---|---|
| Runtime | Node.js | 24 | agreed |
| Framework | Next.js (App Router, Cache Components on), React, TypeScript | 16.5.1 / 19.3.1 / 6.0.3 | agreed; TypeScript 7 when typescript-eslint supports it |
| Styling | Tailwind CSS (via `@tailwindcss/turbopack`); Dusk tokens in `src/app/globals.css` | 4.3.5 | agreed |
| Hosting | Vercel (functions in Singapore, close to PH users) | — | agreed |
| Database and file storage | Supabase (Postgres 17, Storage, PostGIS), Singapore region; Supabase CLI as a dev dependency (local stack in Docker, migrations, pgTAP). `@supabase/ssr` is not used (the per-user client passes the Clerk token) | CLI 3.7.0; supabase-js 2.120 | agreed |
| Sign-in | Clerk for now (pre-investor stage), connected to Supabase as a third-party sign-in provider. Sign up with **email** at the soft launch (mobile number and SMS codes wait for the SMS provider decision, P.14). **Two-step required for every user** (Clerk "Require multi-factor authentication"): authenticator app (e.g. Google Authenticator) recommended, backup codes always. Admin and helpdesk: authenticator app only (accounts that verify people). Users and workers set up 2-step as a sign-up step. MFA needs a paid Clerk plan. Planned switch to Better Auth after investor approval | @clerk/nextjs 7.12 | agreed |
| Email | Resend, behind our own `EmailSender` (`src/server/email/`): our own template function (escaped HTML + plain text, en/tl/ceb), no React Email; fake outbox (JSON files in `.outbox/`) locally and in CI; on Vercel `EMAIL_TRANSPORT` unset means every send fails until the domain is verified; nothing in the app sends email between P.1.0 and P.2.1's helpdesk invite (stack kept, user 2027-01-01). The admins' notices go to one shared address, `ADMIN_NOTIFY_EMAIL` (e2e sets its own in `playwright.config.ts`) | resend 6.43.1 | agreed (2026-12-17) |
| Languages | next-intl: English (`en`), Tagalog (`tl`), Bisaya/Cebuano (`ceb`) | 4.17 | agreed |
| Search by distance and maps | Soft launch: no map; nearest workers by distance between barangay centre points in PostGIS (`geography(Point)`, GiST, `ST_DWithin`, KNN order), centre points loaded by migration (source decided in P.5). A map later: Leaflet + OpenStreetMap data, tiles from a tile provider, never the public tile.openstreetmap.org servers | — (Leaflet not installed) | agreed (pivot) |
| Mobile | Web app: responsive + installable (PWA), works on all phones. Native app (React Native or wrapped PWA) decided later | — | agreed |
| AI (after the soft launch: admin AI with tools, user AI with photo → skill) | Claude API | @anthropic-ai/sdk (not installed; added in P.11 after `npm view`) | agreed |
| Unit tests | Vitest | 5.1 | agreed |
| End-to-end tests | Playwright | 1.65 | agreed |
| Lint | ESLint | 10.16 | agreed |
| Security checks | `npm audit`, gitleaks (CI + pre-commit); OWASP ZAP baseline scan on preview deploys. Static analysis: Semgrep always; CodeQL too while the repo is public (on private repos it needs paid GitHub Code Security) | — | agreed |
| Error tracking | Sentry (errors + AI-call issues), added before the public launch | — | agreed |
| CI/CD | GitHub Actions + Vercel previews | — | agreed |

Why Clerk over Supabase Auth: the design needs SMS codes, authenticator apps (required for admin) and backup codes. Supabase Auth has no backup codes; Clerk has all three. (Checked in Context7, 2026-12-07.)

## Architecture rules

- **Keep a native app possible.** Business logic lives in `src/server/` services, never only inside Server Actions or page components. Server Actions (for the web) and `/api/v1/*` route handlers (for a future Android/iOS app) are thin wrappers over the same services.
- **Database security lives in the database.** Every Supabase table has row-level security on; role checks use the Clerk user and role from the session token. Staff (helpdesk, admin) write only through `security definer` functions that check the role; reads that must be logged (documents, reported threads) also go only through definer functions, never a plain staff policy (plan section 6). Every audited table gets the `app.audit_row()` trigger with its own value allow-list in the migration that creates it.
- **Roles** (database enum `app_role` since slice P.1.1): `user`, `worker`, `helpdesk`, `admin` ([phase-pivot.md](docs/phases/phase-pivot.md) section 2). Staff = helpdesk or admin (`app.is_helpdesk()`, `app.is_staff()`, each with a verified second factor like `app.is_admin()`). Every change to `users`, `user_roles` and `barangays` is written to `audit_log` by a database trigger (field names; values only for allow-listed non-personal fields); nobody reads or writes that log directly. Kagawads, mayors and councilors are page content, not accounts.
- **Sign-in is swappable.** Only `src/server/auth/` imports Clerk on the server (plus `clerkMiddleware` in `src/proxy.ts`, and the Clerk UI pieces under `src/components/auth/`). Everything else calls our own functions (`getCurrentUser()`, `requireRole()`, etc.). Roles (and, from P.3 and P.6, a worker's or user's barangay) live in Supabase, keyed by our own user id, not Clerk's. This keeps the later move to Better Auth to one folder plus a user migration.
- **No hard-coded text in components.** Every user-facing string comes from the `en` / `tl` / `ceb` message files.

## Folders

- `design/brand/` — scripts that generate the logo (`logo.js`) and hero skyline (`scene.js`) SVGs, and `react.js`, which writes them into the app as `src/components/brand/Skyline.tsx` and `LogoMark.tsx` (generated, never edited by hand). Source of truth for brand art.
- `design/canvas-tools/` — preview/screenshot (`dcpreview.js`, `shot.sh` + `shot.mjs`, `mshot.sh` for phone frames), start-screen builder (`build.js` + `src/`), `canvas-hashes.txt` (last known canvas version and its file hashes), phone-frame restyler (`mframe.py` + `phone-rules.css`), old-theme → Dusk mapper (`dusk.py`). Design tooling only, not app code.
- `.claude/agents/` — `reviewer` and `design-checker` agents.
- `src/app/[locale]/` — pages, one route tree per language; signed-in admin pages in `admin/(console)/` (the console home and the barangay list; login and recover stay outside it, on the sky); `helpdesk/` (Helpdesk home since slice P.2.0: a second staff sign-in area, same CSP and proxy rules; its members sign in at the admin login, admins may open it too). The captain join, the general `/sign-in` and its recovery, My application, captain invites, the application screen and Activate were removed in slice P.1.0 (kept in the `archive/barangay-v1` tag; `/sign-in` comes back in P.3). `src/components/admin/` — `AdminBar` (with a `helpdesk` variant: the canvas HelpdeskBar, one phone layout), `BarangayFilters` (search + province/city, a GET form into the URL; dropdowns apply 400 ms after the last change, `use-apply-later.ts`), `BarangayList` (table + phone cards; names as plain text, no status since P.1.0), `TestChip` (the "Test" label on invented places, slice 2.2.7), `Pager` (+ pure `pager-window.ts`; texts in the `Pager` messages group). `src/i18n/` — routing, message loading, locale-aware `Link`. `messages/` — all user-facing text (`en`, `tl`, `ceb`). `src/components/` — shared UI. `src/lib/` — pure rules used by both browser and server (`password-policy.ts`: minimum length and Clerk's byte limit, must match the Clerk dashboard; `keep-together.ts`: "2-step" and "6-digit" never break at their hyphen; `search-name.ts`: the accent-free search form of place names, must match `barangays.search_name` and `cities.search_name`). `src/server/` — services and server-only rules (`security/csp.ts` builds the Content-Security-Policy; `places/` lists provinces, cities and barangays; `auth/` is the only server code that imports Clerk: `getCurrentUser()`, `requireRole()` (one role or any of several; a signed-in staff member on another role's page goes to their own home), `mayHaveRole()` (the staff sign-in, before 2-step setup), staff bootstrap (admin or helpdesk), `return-path.ts` (safe return path, the proxy's staff-area rules, `staffHome()` and the sign-in's `signInDestination()`, pure), `admin-marker.ts` (the ended-session marker cookie); `users/` reads our users and roles; `admin/barangays.ts` is the admin barangay list (page rule, `admin_list_barangays` call, every search word over the barangay or its city and natural order, zod check of the rows, `placeOptions`: the provinces and only the chosen province's cities); `email/` sends email (no caller in the app between P.1.0 and P.2): `EmailSender` (`types.ts`), Resend adapter, fakes (memory; `.outbox/` JSON files, git-ignored, which e2e reads), `config.ts` (which transport from `EMAIL_TRANSPORT`, and `appBaseUrl()` for links), `render.ts` (`escapeHtml`, `safeHref`, `RenderedEmail`), template functions (`admin-application.ts`), `notify-admins.ts` (the admins' "New application to check" to `ADMIN_NOTIFY_EMAIL`; kept with its template for P.3, which rewrites it as "New worker to verify"); `db/supabase.ts` is the per-user Supabase client; `files/file-type.ts` tells JPG, PNG and PDF from their first bytes (kept for P.3's worker documents); `db/deploy-env.ts` is the pure check next.config.ts runs on Vercel preview and production builds: refuses local-stack, http, non-`supabase.co` or secret Supabase values). `src/components/auth/` — the Clerk sign-in UI pieces: `AuthProvider` (ClerkProvider, with `setupPath`; on the staff areas only), `SignInFlow` (the admin login's sign-in flow; texts from the `AdminLogin` group through `SignInTextsContext`, so P.3's general sign-in can bring its own group back), `AdminSignIn` (the admin login's wrapper), `backup-pending.ts` (backup codes shown but not confirmed, in sessionStorage), `upload-file.ts` (PUTs a file to a signed upload URL with a stall timer; no caller until P.3's worker documents), `SignInLogo` (the full logo, a server component passed to every sign-in screen as its `logo` slot so it stays out of the browser bundle), `TwoStepSetup` (authenticator setup and backup codes), `RecoverFlow` (the password reset of `/admin/recover`; texts from `AdminRecover`, and its sign-in's group with them), `LostAuthenticator` ("Lost my authenticator" tab, guidance only), `RecoverTabs` (a recovery page's two tabs, as links), `recover-tab.ts` (the tab in the address, the recovery path and text groups), `SecondFactorForm` (authenticator or backup code), `sign-in-ui.tsx` (frame, fields, error line, icons), pure rules with unit tests (`sign-in-errors.ts`, `after-password.ts`, `after-setup.ts`, `recover-start.ts`).
- `docs/translations/review-sheet.md` — every user-facing text in en / tl / ceb side by side, by screen in demo order (generated; the user's review copy with corrections is a claude.ai doc linked from the file's PR).
- `docs/roadmap.md` — the pivot's dates: timeline to the 19 January soft launch, capacity, cut order.
- `docs/architecture.md` — how the parts connect (diagram), the environments (local, CI, preview, production), where each secret lives by name, and what runs on a PR and on a merge.
- `docs/decisions.md` — the decisions log (newest first); `docs/open-questions.md`; `docs/gotchas.md` — traps already hit; `docs/follow-ups.md` — small unfinished work; `docs/design-canvas.md` — working on the design canvas; `docs/checklists.md` — the steps for each moment of the work. `changes/` — one file per PR (changelog line + decisions), folded by `npm run changes:fold`.
- `docs/phases/` — one file per phase: kickoff notes (scope, technologies, workflow chart) agreed before its stories. `docs/setup/` — `applications-setup.md` (reusable playbook for setting up any project in shared GitHub/Vercel/Supabase/Clerk accounts) `accounts.md` (SkillsPinas's own values) and `domain-and-email.md` (skillspinas.com on Vercel, GoDaddy DNS, Resend domain and region: the 4 January steps).
- `supabase/` — `config.jsonc` (local stack; ports 553xx so another project's stack can run alongside), `migrations/` (the only way the schema changes), `tests/` (pgTAP RLS tests), `seed.sql` (empty on purpose). `src/server/db/database.types.ts` — generated types (CI checks they match).
- `docs/runbooks/` — step-by-step procedures for admins (`admin-2fa-reset.md`: resetting another admin's 2-step login).
- `docs/data/` — data sources (`places.md`: PSA PSGC source, counts, terms, refresh steps).
- `e2e/` — Playwright tests (`helpers/accounts.ts` creates and deletes throwaway Clerk + Supabase accounts; `global.setup.ts` gets the Clerk testing token; `screenshots.spec.ts` + `__screenshots__/`: Linux-only baselines from CI, skipped on Windows; `db-errors/` + `helpers/local-db.ts`: error tests that revoke grants in the local database, own project, run last). `scripts/admin-create.ts` — creates an admin (see Commands). `scripts/psgc/` — PSGC → migration script (`source/` is git-ignored, for the hand-downloaded PSA file). `scripts/cleanup/` — the daily cleanup (`daily.sh`, run by `.github/workflows/cleanup.yml` with the `dev-database` environment's secret key; `daily.test.sh` checks it against the local stack). `scripts/` — small dev helpers (`session-check.sh` is the start-of-session check; `changes/fold.mts` folds `changes/`; `translations/review-sheet.mts` builds the en/tl/ceb review sheet by screen; `vitest.mjs` fixes the Windows lowercase-drive bug; `push-ci-secrets.sh` copies CI secrets from `.env.local` to GitHub without printing them).
- `.mcp.json` — project connectors (MCP); no secrets, sign-in is per person via `/mcp`.
- `.github/` — CI (`ci.yml`; e2e on desktop + 360), the full e2e matrix nightly and by hand (`e2e-full.yml`; shared steps in `scripts/ci/`), the daily cleanup (`cleanup.yml`), ZAP baseline on previews (`zap.yml`; accepted findings in `.zap/rules.tsv`), CodeQL (`codeql.yml`, delete when private), Dependabot, PR and user-story templates. `.githooks/pre-commit` — gitleaks secret scan.
- Repo: https://github.com/rad-code05/SkillsPinas (public until just before the public launch; decided 2026-12-17).

## Commands

- `npm run session:check`: start-of-session and before-handoff check (read-only) · `npm run changes:check` (check `changes/*.md`) · `npm run changes:fold` (end of a phase: fold `changes/` into CHANGELOG.md and docs/decisions.md, then a docs PR) · `npm run translations:sheet` (rebuild `docs/translations/review-sheet.md` after any text change).
- `npm run dev` · `npm run build` / `npm start` · `npm run lint` · `npm run typecheck` (`next typegen && tsc --noEmit`) · `npm test` (Vitest) · `npm run e2e` (Playwright; build first; all sizes; `E2E_SCOPE=pr` = CI's per-PR set, desktop + 360 + db-errors; before a PR locally: the whole per-PR set only if the slice touches shared code, else the touched screens' specs at desktop, 360 and 430 + `--project=db-errors` with its dependencies (`--no-deps` breaks its Clerk token), [checklists](docs/checklists.md); the full set runs nightly and by hand in `e2e-full.yml`, Actions → E2E full matrix → Run workflow) · `npm run check` (lint + types + unit).
- Local Semgrep (same as CI): `docker run --rm -v "$(pwd -W):/src" -w /src semgrep/semgrep:1.188.0 semgrep scan --error --metrics=off --config p/default --config p/typescript --config p/react --config p/nextjs --exclude design` (prefix `MSYS_NO_PATHCONV=1` in Git Bash).
- Daily cleanup against the local stack: `bash scripts/cleanup/daily.test.sh` (Git Bash; the local stack running; no Storage needed until P.3).
- Database (Docker running): `npx supabase db start` · `npx supabase db reset` (rebuild from migrations + seed) · `npx supabase test db` (pgTAP) · `npx supabase migration new <name>` · `npx supabase gen types typescript > src/server/db/database.types.ts` (Git Bash, not PowerShell: its `>` writes UTF-16; commit the result) · `npx supabase stop`. Hosted dev DB: never by hand; `db-deploy.yml` runs `db push --remote` on merge. There is no check against the hosted DB before merging: CI's local `db reset` + pgTAP is the check, and the deploy job's log shows what it applied. `db push --remote --dry-run` doesn't work from a laptop: without `SUPABASE_DB_PASSWORD` (removed on purpose, see next line) CLI 3.5–3.7 creates a temporary login role with write access, which our token isn't allowed to do (`database_write` missing, seen 2026-12-16).
- CI secrets: fill `.env.local`, then `bash scripts/push-ci-secrets.sh` (Git Bash; writes to the `dev-database` environment). Then remove `SUPABASE_DB_PASSWORD` from `.env.local` (keep it in the password manager): the CLI reads `.env.local`, and without the password nobody can push migrations by hand from a laptop. Claude never runs `--remote` except with `--dry-run`.
- If Vitest fails with "Cannot find native binding" (an npm optional-dependency bug, usually after `npm uninstall`): `rm -rf node_modules && npm ci` (keeps the lockfile). Don't let `npm install` rewrite the lockfile on Windows: it drops other platforms' packages; regenerate it in Linux instead: `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/app" -w /app node:24 npm install --package-lock-only --ignore-scripts <pkg>`.
- Create an admin: `npm run admin:create -- --email <email> --name "<name>"` (add `--role helpdesk` for a helpdesk member, until P.2.1's invite) (PowerShell 7; steps and the hosted-database settings in [docs/setup/accounts.md](docs/setup/accounts.md) "Admin accounts"). Local e2e needs the local stack running (`npx supabase start -x studio,imgproxy,realtime,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta`) and `.env.local` pointing at it.
- Places data from PSA PSGC: `python -I scripts/psgc/psgc_to_migration.py <PSGC datafile.xlsx> <10-digit province code> <supabase/migrations/new.sql>` (steps in [docs/data/places.md](docs/data/places.md)).
- Brand previews: `node design/brand/logo.js <out.html>` and `node design/brand/scene.js <src.dc.html> <dst.dc.html> <preview.html>`. After changing either script: `node design/brand/react.js` (rewrites the app's brand components; commit them).
- Build Dusk start screens: `node design/canvas-tools/build.js <ThemeDusk.dc.html> design/brand/logo.js design/canvas-tools/src <outProjectDir>`.
- Restyle a phone frame: `python design/canvas-tools/mframe.py <in m-X.dc.html> <out> <bottomBarColour> <pillColour>`.
- Map an old-theme screen to Dusk: `python design/canvas-tools/dusk.py <in.dc.html> <out.dc.html>` (prints `LEFT …` if old tokens remain).
