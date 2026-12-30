# SkillsPinas — CLAUDE.md

A web app that helps residents in the Philippines find skilled workers cleared by their barangay.
Design, roles and workflows: see [SKILLSPINAS_NOTES.md](SKILLSPINAS_NOTES.md) (89-screen design canvas, link inside).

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
- Admin and officials always use two-step sign-in.
- Uploaded files (proof of office, photos) are type- and size-checked and stored privately.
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
- Error tracking with Sentry, added in a later slice (before the Surigao pilot goes live): app errors plus failed or slow AI calls. Never send personal data (phone numbers, IDs, addresses, message text) to Sentry.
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

## Roadmap (approved 2026-12-08, MVP plan 2026-12-16)

Phases follow the role chain: admin invites a captain → admin activates the barangay → captain sets it up → workers register there → captain clears them → residents find and hire cleared workers → reviews. Each role's sign-up comes in the phase where that role first has something to do. Before any code in a phase, its stories (with acceptance criteria) go into GitHub Issues and the user approves them. Each phase ends with a demo and the user's sign-off. **MVP / presentation on 29 January 2027**: Phases 1–4 (with representative approvers in Phase 3) and 5a; the mayor page (4m) moved after the MVP on 2026-12-16; the complete package (all roles, AI included) follows around mid-March, before the pilot. Dates, scope changes and the cut order: [docs/roadmap.md](docs/roadmap.md).

| Phase | Serves | Stories | Demo |
|---|---|---|---|
| 0 Foundation | — | Setup + CI (PR #2); Vercel previews, CSP, ZAP | Live preview link |
| 1 Admin & places | Admin | Sign-in core (Clerk + Supabase roles/RLS, 2-step, recovery); admin login (authenticator only); Surigao province/city/barangay data | Admin signs in with 2-step, sees Surigao barangays |
| 2 Captain & officials | Captain, admin | Admin invites captain → captain joins (code + proof of office + 2-step) → admin checks the documents and activates the barangay or returns it with a reason → captain sets up the barangay page (kagawads, projects, photos with consent). Replace officials after an election (2.4) moves to February | One barangay open for workers |
| 3 Worker | Worker, captain, approvers | Admin invites up to 2 representative approvers per barangay (captain notified; they approve workers like the captain) → sign up picking an open barangay (one barangay in one city only) → register skills + documents → captain or approver approves or returns with reasons → status page → worker home → roster renew/suspend | A cleared worker exists |
| 4 Public discovery | Anyone | Home, skills directory, Places → Province → City → Barangay (credit PSA as the source, its terms), worker profile; About, Privacy, Terms, Tour | Visitor browses cleared workers |
| 4m Mayor page (after the MVP) | Mayor's office editor, admin | Editor joins (one city) → mayor page (mayor, vice mayor, councilors, photos with consent); the admin can edit on the editor's behalf | A city's mayor page is live |
| 5a Resident: find | Resident | Sign up (mobile + SMS); find by skill or map; contact | Resident contacts a worker |
| 5b Resident: ask | Resident, worker | Post an issue → worker job board → offers | Worker answers a request |
| 5c Resident: hire | Resident, worker | Book → done → review; messages; notifications; top workers of the month | Full job, request to review |
| 6 AI | Resident, worker | Photo → skill, post prefill, Assistant, moderation flags, Sentry, AI rate limits | AI saves typing, safely |
| 7 Mayor & oversight | Mayor, admin, captain | Mayor join, city desk, admin reports/moderation, captain job watch (mayor page moved to 4m) | City-wide view |
| 8 Pilot readiness | Everyone | Native-speaker translation review, Data Privacy Act checks, backup/restore test, cheap-phone load test, full screen-size matrix | Surigao go-live |
| 9 Helpdesk | Helpdesk | Helpdesk role: edits barangay and mayor pages in all cities | After the pilot |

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
| Database and file storage | Supabase (Postgres 17, Storage, PostGIS), Singapore region; Supabase CLI as a dev dependency (local stack in Docker, migrations, pgTAP) | CLI 3.7.0; supabase-js 2.120, @supabase/ssr 0.12 | agreed |
| Sign-in | Clerk for now (pre-investor stage), connected to Supabase as a third-party sign-in provider. Sign up with **email or mobile number**. **Two-step required for every user** (Clerk "Require multi-factor authentication"): authenticator app (e.g. Google Authenticator) recommended, SMS code as fallback, backup codes always. Admin, mayor and captain: authenticator app only (accounts that approve people). Residents and workers set up 2-step as a sign-up step. MFA needs a paid Clerk plan. Planned switch to Better Auth + a PH SMS gateway after investor approval | @clerk/nextjs 7.11 | agreed |
| Email | Resend, behind our own `EmailSender` (`src/server/email/`): our own template function (escaped HTML + plain text, en/tl/ceb), no React Email; fake outbox (JSON files in `.outbox/`) locally and in CI; on Vercel `EMAIL_TRANSPORT` unset means every send fails (invite saved as Not sent) until the domain is verified. The admins' notices go to one shared address, `ADMIN_NOTIFY_EMAIL` (e2e sets its own in `playwright.config.ts`) | resend 6.43.1 | agreed (2026-12-17) |
| Languages | next-intl: English (`en`), Tagalog (`tl`), Bisaya/Cebuano (`ceb`) | 4.16 | agreed |
| Maps | Leaflet + OpenStreetMap data, tiles from a tile provider — never the public tile.openstreetmap.org servers (their policy bars heavy/commercial app use). Radius search in PostGIS | leaflet 1.9, react-leaflet 5.0 | agreed; tile provider open |
| Mobile | Web app: responsive + installable (PWA), works on all phones. Native app (React Native or wrapped PWA) decided later | — | agreed |
| AI (photo → skill, post prefill, helper, moderation) | Claude API | @anthropic-ai/sdk 1.17 | agreed |
| Unit tests | Vitest | 5.1 | agreed |
| End-to-end tests | Playwright | 1.65 | agreed |
| Lint | ESLint | 10.16 | agreed |
| Security checks | `npm audit`, gitleaks (CI + pre-commit); OWASP ZAP baseline scan on preview deploys. Static analysis: Semgrep always; CodeQL too while the repo is public (on private repos it needs paid GitHub Code Security) | — | agreed |
| Error tracking | Sentry (errors + AI-call issues), added before the pilot goes live | — | agreed |
| CI/CD | GitHub Actions + Vercel previews | — | agreed |

Why Clerk over Supabase Auth: the design needs SMS codes, authenticator apps (required for admin) and backup codes. Supabase Auth has no backup codes; Clerk has all three. (Checked in Context7, 2026-12-07.)

## Architecture rules

- **Keep a native app possible.** Business logic lives in `src/server/` services, never only inside Server Actions or page components. Server Actions (for the web) and `/api/v1/*` route handlers (for a future Android/iOS app) are thin wrappers over the same services.
- **Database security lives in the database.** Every Supabase table has row-level security on; role checks use the Clerk user and role from the session token.
- **Roles:** resident, worker, captain, mayor, admin; representative approver (up to 2 per barangay, approves workers like the captain; Phase 3, role name decided then); later the mayor's office editor `city_editor` (one city; after the MVP) and helpdesk (all cities, after the pilot). Captains and approvers see only their barangay; mayors and mayor's office editors only their city. Kagawads, vice mayors and councilors are page content, not accounts.
- **Sign-in is swappable.** Only `src/server/auth/` imports Clerk on the server (plus `clerkMiddleware` in `src/proxy.ts`, and the Clerk UI pieces under `src/components/auth/`). Everything else calls our own functions (`getCurrentUser()`, `requireRole()`, etc.). Roles and barangay/city assignments live in Supabase, keyed by our own user id, not Clerk's. This keeps the later move to Better Auth to one folder plus a user migration.
- **No hard-coded text in components.** Every user-facing string comes from the `en` / `tl` / `ceb` message files.

## Folders

- `design/brand/` — scripts that generate the logo (`logo.js`) and hero skyline (`scene.js`) SVGs, and `react.js`, which writes them into the app as `src/components/brand/Skyline.tsx` and `LogoMark.tsx` (generated, never edited by hand). Source of truth for brand art.
- `design/canvas-tools/` — preview/screenshot (`dcpreview.js`, `shot.sh` + `shot.mjs`, `mshot.sh` for phone frames), start-screen builder (`build.js` + `src/`), `canvas-hashes.txt` (last known canvas version and its file hashes), phone-frame restyler (`mframe.py` + `phone-rules.css`), old-theme → Dusk mapper (`dusk.py`). Design tooling only, not app code.
- `.claude/agents/` — `reviewer` and `design-checker` agents.
- `src/app/[locale]/` — pages, one route tree per language; signed-in admin pages in `admin/(console)/` (login and recover stay outside it, on the sky; `barangays/[barangayId]/` is a barangay's application screen, slice 2.3.1, and its `documents/[kind]/route.ts` serves one proof file through our server; `actions.ts` is Activate, Return and Send the email again, slices 2.3.2–2.3.3); `join/` is the captain join (public; code step from slice 2.2.0, account from 2.2.1, send for checking from 2.2.3; its layout loads Clerk without a task URL; the page picks the start from the session, `join-start.ts`); `sign-in/` is the general sign-in (slice 2.2.3; captains so far: finish the join or open My application; an account whose invite claim never ran enters its code once), and `sign-in/recover/` its password reset and "Lost my authenticator" (slice 2.2.6); `captain/application/` is My application (canvas CaptainStatus: unfinished, waiting, returned and activated; `requireApplicantOrCaptain()`; it carries the join's CSP because a returned application uploads there). `src/components/captain/` — `CaptainBar` (the applicant's night bar), `ReturnedDocuments` (a returned application's documents and "Send again for checking", the join's rows). `src/components/admin/` — `AdminBar`, `InviteForm` (+ pure `barangay-match.ts`), `BarangayFilters` (search + province/city/status, a GET form into the URL; dropdowns apply 400 ms after the last change, `use-apply-later.ts`, shared with `InviteForm`'s province), `BarangayList` (table + phone cards), `StatusChip` (a barangay's status chip, canvas AdminBarangays, slice 2.3.0), `DecideBox` (Activate or the reason panel in one place, slice 2.3.3), `ActivateForm` (the application screen's DILG tick, date, Activate and "Return with reasons"; submitted by hand so a refusal keeps the fields, slice 2.3.2), `ReturnForm` (the reasons, the documents to send again and the note, slice 2.3.3), `EmailAgain` ("Send the email again" when the decision's email didn't go out), `TestChip` (the "Test" label on invented places, slice 2.2.7), `Pager` (+ pure `pager-window.ts`; shared by the barangay list and the sent invites, texts in the `Pager` messages group), `SentInvites` (sent-invites table + phone cards, Resend / Revoke with the inline confirmation). `src/i18n/` — routing, message loading, locale-aware `Link`. `messages/` — all user-facing text (`en`, `tl`, `ceb`). `src/components/` — shared UI. `src/lib/` — pure rules used by both browser and server (`proof-files.ts`: proof-of-office kinds, types, 10 MB, the picker's accept list and the browser's precheck; `password-policy.ts`: minimum length and Clerk's byte limit, must match the Clerk dashboard; `keep-together.ts`: "2-step" and "6-digit" never break at their hyphen; `search-name.ts`: the accent-free search form of place names, must match `barangays.search_name` and `cities.search_name`; `barangay-status.ts`: the admin list's barangay statuses, must match `app.barangay_status`; `dilg-date.ts`: today in Manila and the DILG date's range, at most 60 days back, must match `admin_activate_barangay`; `return-reasons.ts`: Return's reasons and the note's limit, must match `admin_return_application`). `src/server/` — services and server-only rules (`security/csp.ts` builds the Content-Security-Policy; `places/` lists provinces, cities and barangays; `auth/` is the only server code that imports Clerk: `getCurrentUser()`, `requireRole()`, `getApplicant()` (captain applicant: 2-step, authenticator only, open application), `requireApplicant()`, `getCaptain()` and `requireApplicantOrCaptain()` (My application, before and after activation), `sessionState()`, `checkApplicantAccount()` (the general sign-in, before 2-step setup), `issueSignUpTicket()` and `newAccountSession()` for the captain join, admin bootstrap, `return-path.ts` (safe return path and the proxy's admin-area rules, pure), `admin-marker.ts` (the ended-session marker cookie); `users/` reads our users and roles; `admin/activate.ts` is Activate (zod, `admin_activate_barangay`, then the captain's email); `admin/return.ts` is Return (zod, `admin_return_application`, then the captain's email); `admin/decision-email.ts` sends and marks the captain's email about a decision and "Send the email again" (one idempotency key per decision); `admin/applications.ts` is the application screen (`admin_barangay_application`, and each document read through a 5-minute signed URL, its first bytes checked, streamed with the checked type); `admin/barangays.ts` is the admin barangay list (page rule, `admin_list_barangays` call with the derived status, every search word over the barangay or its city and natural order, zod check of the rows, `placeOptions`: the provinces and only the chosen province's cities); `admin/invites.ts` is the captain invite service (zod, `admin_create_captain_invite` → email → `admin_mark_captain_invite_sent` by send id, the picker's `admin_invite_barangays`; `inviteFormData`: the province choice, default the first province with real places; resend, revoke and the sent-invites list; one idempotency key per send); `email/` sends email: `EmailSender` (`types.ts`), Resend adapter, fakes (memory; `.outbox/` JSON files, git-ignored, which e2e reads), `config.ts` (which transport from `EMAIL_TRANSPORT`, and `appBaseUrl()` for links), template functions (`captain-invite.ts`, `admin-application.ts`, `captain-activated.ts`, `captain-returned.ts`: reasons and documents, never the note), `notify-admins.ts` (the admins' "New application to check" to `ADMIN_NOTIFY_EMAIL`); `db/supabase.ts` is the per-user Supabase client (and `createAnonDb()` for visitors not signed in, e.g. the join code check); `join/invite-code.ts` is the join page's code check (tidies the code, HMAC of the visitor IP with `IP_HASH_KEY`, `check_captain_invite_code`); `join/join-start.ts` says where a captain picks up the join and where the sign-in leads; an activated captain or a returned applicant goes to My application (pure, with its dependencies); `join/application.ts` reads the applicant's own application and each document's state (uploaded, expired after 23 hours, missing, sent); `join/send-for-checking.ts` is "Send for checking" and, for a returned application, "Send again" (`submit_captain_application`, then the admins' email); `join/documents.ts` is the documents step (`reserve_proof_upload`, the 15-an-hour limit, then a signed upload in the application's folder, first-bytes check, `record_proof_document`, old file deleted); `files/file-type.ts` tells JPG, PNG and PDF from their first bytes; `join/captain-join.ts` is "Continue" (`begin_captain_join` + a Clerk sign-up ticket) and the claim (`claim_captain_invite`; deletes the new Clerk account only after a final refusal); `db/deploy-env.ts` is the pure check next.config.ts runs on Vercel preview and production builds: refuses local-stack, http, non-`supabase.co` or secret Supabase values). `src/components/auth/` — the Clerk sign-in UI pieces: `AuthProvider` (ClerkProvider; `setupPath` on the admin area, the general sign-in and the captain's pages), `SignInFlow` (the one sign-in flow for the admin login and `/sign-in`; texts from `AdminLogin` or `SignIn`, same keys, picked by `SignInTextsContext`), `AdminSignIn` (the admin login's wrapper), `backup-pending.ts` (backup codes shown but not confirmed, in sessionStorage), `JoinCaptain` (the captain join on the sign-in frame: code, invite card, password, authenticator, backup codes, one fresh code, the documents step; reads `#code=` in the browser; no `startTransition` around Clerk calls), `JoinDocuments` (the documents step: one row per kind with its state, upload with progress and Try again, the attestation and "Send for checking", "Sign out for now"; `upload-file.ts` PUTs to the signed URL with a stall timer), `SignInLogo` (the full logo, a server component passed to every sign-in screen as its `logo` slot so it stays out of the browser bundle), `TwoStepSetup` (authenticator setup and backup codes, shared by admin and captain), `RecoverFlow` (the one password reset for `/admin/recover` and `/sign-in/recover`; texts from `AdminRecover` or `SignInRecover`, same keys, and their sign-in's group with them), `LostAuthenticator` ("Lost my authenticator" tab, guidance only, both pages), `RecoverTabs` (a recovery page's two tabs, as links), `recover-tab.ts` (the tab in the address, the recovery paths and text groups), `SecondFactorForm` (authenticator or backup code, shared), `sign-in-ui.tsx` (frame, fields, error line, icons), pure rules with unit tests (`sign-in-errors.ts`, `after-password.ts`, `after-setup.ts`, `recover-start.ts`).
- `docs/translations/review-sheet.md` — every user-facing text in en / tl / ceb side by side, by screen in demo order (generated; the user's review copy with corrections is a claude.ai doc linked from the file's PR).
- `docs/roadmap.md` — the MVP plan: scope changes, timeline to 29 January 2027, cut order.
- `docs/architecture.md` — how the parts connect (diagram), the environments (local, CI, preview, production), where each secret lives by name, and what runs on a PR and on a merge.
- `docs/decisions.md` — the decisions log (newest first); `docs/open-questions.md`; `docs/gotchas.md` — traps already hit; `docs/follow-ups.md` — small unfinished work; `docs/design-canvas.md` — working on the design canvas; `docs/checklists.md` — the steps for each moment of the work. `changes/` — one file per PR (changelog line + decisions), folded by `npm run changes:fold`.
- `docs/phases/` — one file per phase: kickoff notes (scope, technologies, workflow chart) agreed before its stories. `docs/setup/` — `applications-setup.md` (reusable playbook for setting up any project in shared GitHub/Vercel/Supabase/Clerk accounts) `accounts.md` (SkillsPinas's own values) and `domain-and-email.md` (skillspinas.com on Vercel, GoDaddy DNS, Resend domain and region: the 4 January steps).
- `supabase/` — `config.jsonc` (local stack; ports 553xx so another project's stack can run alongside), `migrations/` (the only way the schema changes), `tests/` (pgTAP RLS tests), `seed.sql` (empty on purpose). `src/server/db/database.types.ts` — generated types (CI checks they match).
- `docs/runbooks/` — step-by-step procedures for admins (`admin-2fa-reset.md`: resetting another admin's 2-step login).
- `docs/data/` — data sources (`places.md`: PSA PSGC source, counts, terms, refresh steps).
- `e2e/` — Playwright tests (`helpers/accounts.ts` creates and deletes throwaway Clerk + Supabase accounts; `helpers/invites.ts` reads the fake outbox and the local invite rows; `global.setup.ts` gets the Clerk testing token; `screenshots.spec.ts` + `__screenshots__/`: Linux-only baselines from CI, skipped on Windows; `db-errors/` + `helpers/local-db.ts`: error tests that revoke grants in the local database, own project, run last). `scripts/admin-create.ts` — creates an admin (see Commands). `scripts/psgc/` — PSGC → migration script (`source/` is git-ignored, for the hand-downloaded PSA file). `scripts/cleanup/` — the daily cleanup (`daily.sh`, run by `.github/workflows/cleanup.yml` with the `dev-database` environment's secret key; `daily.test.sh` checks it against the local stack). `scripts/` — small dev helpers (`session-check.sh` is the start-of-session check; `changes/fold.mts` folds `changes/`; `translations/review-sheet.mts` builds the en/tl/ceb review sheet by screen; `vitest.mjs` fixes the Windows lowercase-drive bug; `push-ci-secrets.sh` copies CI secrets from `.env.local` to GitHub without printing them).
- `.mcp.json` — project connectors (MCP); no secrets, sign-in is per person via `/mcp`.
- `.github/` — CI (`ci.yml`; e2e on desktop + 360), the full e2e matrix nightly and by hand (`e2e-full.yml`; shared steps in `scripts/ci/`), the daily cleanup (`cleanup.yml`), ZAP baseline on previews (`zap.yml`; accepted findings in `.zap/rules.tsv`), CodeQL (`codeql.yml`, delete when private), Dependabot, PR and user-story templates. `.githooks/pre-commit` — gitleaks secret scan.
- Repo: https://github.com/rad-code05/SkillsPinas (public until just before the pilot, Phase 8; decided 2026-12-17).

## Commands

- `npm run session:check`: start-of-session and before-handoff check (read-only) · `npm run changes:check` (check `changes/*.md`) · `npm run changes:fold` (end of a phase: fold `changes/` into CHANGELOG.md and docs/decisions.md, then a docs PR) · `npm run translations:sheet` (rebuild `docs/translations/review-sheet.md` after any text change).
- `npm run dev` · `npm run build` / `npm start` · `npm run lint` · `npm run typecheck` (`next typegen && tsc --noEmit`) · `npm test` (Vitest) · `npm run e2e` (Playwright; build first; all sizes; `E2E_SCOPE=pr` = CI's per-PR set, desktop + 360 + db-errors; before a PR locally: the whole per-PR set only if the slice touches shared code, else the touched screens' specs + `--project=db-errors` (runs desktop and 360 first; `--no-deps` breaks its Clerk token), [checklists](docs/checklists.md); the full set runs nightly and by hand in `e2e-full.yml`, Actions → E2E full matrix → Run workflow) · `npm run check` (lint + types + unit).
- Local Semgrep (same as CI): `docker run --rm -v "$(pwd -W):/src" -w /src semgrep/semgrep:1.188.0 semgrep scan --error --metrics=off --config p/default --config p/typescript --config p/react --config p/nextjs --exclude design` (prefix `MSYS_NO_PATHCONV=1` in Git Bash).
- Daily cleanup against the local stack: `bash scripts/cleanup/daily.test.sh` (Git Bash; the stack with Storage running).
- Database (Docker running): `npx supabase db start` · `npx supabase db reset` (rebuild from migrations + seed) · `npx supabase test db` (pgTAP) · `npx supabase migration new <name>` · `npx supabase gen types typescript > src/server/db/database.types.ts` (Git Bash, not PowerShell: its `>` writes UTF-16; commit the result) · `npx supabase stop`. Hosted dev DB: never by hand; `db-deploy.yml` runs `db push --remote` on merge. There is no check against the hosted DB before merging: CI's local `db reset` + pgTAP is the check, and the deploy job's log shows what it applied. `db push --remote --dry-run` doesn't work from a laptop: without `SUPABASE_DB_PASSWORD` (removed on purpose, see next line) CLI 3.5–3.7 creates a temporary login role with write access, which our token isn't allowed to do (`database_write` missing, seen 2026-12-16).
- CI secrets: fill `.env.local`, then `bash scripts/push-ci-secrets.sh` (Git Bash; writes to the `dev-database` environment). Then remove `SUPABASE_DB_PASSWORD` from `.env.local` (keep it in the password manager): the CLI reads `.env.local`, and without the password nobody can push migrations by hand from a laptop. Claude never runs `--remote` except with `--dry-run`.
- If Vitest fails with "Cannot find native binding" (an npm optional-dependency bug, usually after `npm uninstall`): `rm -rf node_modules && npm ci` (keeps the lockfile). Don't let `npm install` rewrite the lockfile on Windows: it drops other platforms' packages; regenerate it in Linux instead: `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/app" -w /app node:24 npm install --package-lock-only --ignore-scripts <pkg>`.
- Create an admin: `npm run admin:create -- --email <email> --name "<name>"` (PowerShell 7; steps and the hosted-database settings in [docs/setup/accounts.md](docs/setup/accounts.md) "Admin accounts"). Local e2e needs the local stack running (`npx supabase start -x studio,imgproxy,realtime,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta`) and `.env.local` pointing at it.
- Places data from PSA PSGC: `python -I scripts/psgc/psgc_to_migration.py <PSGC datafile.xlsx> <10-digit province code> <supabase/migrations/new.sql>` (steps in [docs/data/places.md](docs/data/places.md)).
- Brand previews: `node design/brand/logo.js <out.html>` and `node design/brand/scene.js <src.dc.html> <dst.dc.html> <preview.html>`. After changing either script: `node design/brand/react.js` (rewrites the app's brand components; commit them).
- Build Dusk start screens: `node design/canvas-tools/build.js <ThemeDusk.dc.html> design/brand/logo.js design/canvas-tools/src <outProjectDir>`.
- Restyle a phone frame: `python design/canvas-tools/mframe.py <in m-X.dc.html> <out> <bottomBarColour> <pillColour>`.
- Map an old-theme screen to Dusk: `python design/canvas-tools/dusk.py <in.dc.html> <out.dc.html>` (prints `LEFT …` if old tokens remain).
