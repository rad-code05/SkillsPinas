# SkillsPinas — CLAUDE.md

A web app that helps residents in the Philippines find skilled workers cleared by their barangay.
Design, roles and workflows: see [SKILLSPINAS_NOTES.md](SKILLSPINAS_NOTES.md) (89-screen design canvas, link inside).

Keep this file current: update it in the same change whenever a decision, command, folder or rule changes.

## Roles on this project

Claude acts as **co-CTO**: challenge decisions, correct the user when something is wrong or costly, and recommend a better option with the reason. The user makes the final call; agreed changes go in the decisions log.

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
6. **Agile, with proper engineering.** Work is a backlog of small user stories (GitHub Issues), each with acceptance criteria. Each story is split into numbered **slices** (`1.4.0`, `1.4.1`, …), each sized to fit one session: one slice → one branch → one PR; the last slice's PR closes the story. Claude proposes the slice list at the start of a story; when slicing adds nothing (a small story), Claude says so and the user decides. A story is done only when the checks in 3 and 4 pass and it is documented (rule 7).
7a. **Phase kickoff before any code.** Each phase starts with a detailed discussion with the user: (a) what we build, story by story, for which role; (b) the technologies and services used, with versions checked in Context7/npm; (c) a workflow chart (Mermaid) of the screens, data and role hand-offs. Then the stories go into GitHub Issues with acceptance criteria, the user approves them, and we build one feature at a time. The kickoff notes and chart are saved in `docs/phases/phase-N.md`.
7. **Every PR is documented.** The PR description follows the template: what and why, linked story, how it was tested, screenshots for UI changes, both review summaries, risks and follow-ups. The same PR updates any docs it changes (CLAUDE.md, README, decisions log) and adds a line to `CHANGELOG.md`.
8. **Session handoff only near the context limit.** Not after every PR. When the session reaches 80–85% of context, write a short handoff prompt to [HANDOFF.md](HANDOFF.md) covering what's done, what's in progress, the next step and any open questions. Start the next session by reading CLAUDE.md, then HANDOFF.md.
9. **Secrets never go in the repo.** Use `.env.local` (git-ignored) and Vercel/GitHub encrypted settings.

## Engineering principles

**Design and scope**
- Small, vertical slices: each PR delivers one working piece of a workflow, end to end, behind tests.
- Keep it simple. No abstraction until the second real use; no speculative features.
- Make decisions explicit: every significant choice gets a line in the decisions log.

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
- Hero background: dusk sky gradient + drawn skyline (Mayon volcano with smoke, low hills, 7 centre buildings with 2 bahay kubo between them each flanked by 2 coconut palms, 3 shorter buildings each side, palm groves at both edges, water). Pure inline SVG, no image files. Generated by [design/brand/scene.js](design/brand/scene.js). Palms stay shorter than the tallest buildings. The SVG uses viewBox `0 50 1440 210` with `xMidYMax slice` and height `max(150px, 14.6cqi)`, so its height follows the width: wide screens never slice the top off, narrow screens only trim the sides. The section above it needs bottom padding of at least that height (Main: `max(240px, calc(14.6cqi + 30px))`).
- Logo: 7 neighbours (2 women, 5 men) in two rows carry a three-quarter-view bahay kubo on two bamboo poles under the eight-rayed Philippine sun. Full mark ≥ 60 px only (splash, sign-in hero, about, print); app headers use icon + wordmark; below 60 px use the icon (sun + hut on a rounded `#0B2B36` tile) for app icon / favicon. Generated by [design/brand/logo.js](design/brand/logo.js) (`mark({theme:'dark'|'light'})`, `icon()`).
- Icons: one inline-SVG stroke icon set across the app; no emoji as icons.
- Phone sizes we must fit (CSS px): 360×780, 360×800, 375×667, 384×824, 393×852, 412×915, 430×932, 440×956. Plus tablet 768×1024, laptop 1280×800, desktop 1440×900 (design width).
- Playwright screenshot tests (`toHaveScreenshot`) cover key screens at these sizes so layout regressions fail CI.

## Roadmap (approved 2026-12-08, MVP plan 2026-12-16)

Phases follow the role chain: admin invites a captain → admin activates the barangay → captain sets it up → workers register there → captain clears them → residents find and hire cleared workers → reviews. Each role's sign-up comes in the phase where that role first has something to do. Before any code in a phase, its stories (with acceptance criteria) go into GitHub Issues and the user approves them. Each phase ends with a demo and the user's sign-off. **MVP / presentation on 29 January 2027**: Phases 1–4, the mayor page (4m) and 5a; the complete package (all roles, AI included) follows around mid-March, before the pilot. Dates, scope changes and the cut order: [docs/roadmap.md](docs/roadmap.md).

| Phase | Serves | Stories | Demo |
|---|---|---|---|
| 0 Foundation | — | Setup + CI (PR #2); Vercel previews, CSP, ZAP | Live preview link |
| 1 Admin & places | Admin | Sign-in core (Clerk + Supabase roles/RLS, 2-step, recovery); admin login (authenticator only); Surigao province/city/barangay data | Admin signs in with 2-step, sees Surigao barangays |
| 2 Captain & officials | Captain, admin | Admin invites captain → captain joins (code + proof of office + 2-step) → admin verifies and activates the barangay or returns it with a reason → admin replaces officials after an election → captain sets up the barangay page (kagawads, projects, photos with consent) | One barangay open for workers |
| 3 Worker | Worker, captain | Sign up picking an open barangay (one barangay in one city only) → register skills + documents → captain approves or returns with reasons → status page → worker home → roster renew/suspend | A cleared worker exists |
| 4 Public discovery | Anyone | Home, skills directory, Places → Province → City → Barangay (credit PSA as the source, its terms), worker profile; About, Privacy, Terms, Tour | Visitor browses cleared workers |
| 4m Mayor page | Mayor's office editor, admin | Editor joins (one city) → mayor page (mayor, vice mayor, councilors, photos with consent); the admin can edit on the editor's behalf | A city's mayor page is live |
| 5a Resident: find | Resident | Sign up (mobile + SMS); find by skill or map; contact | Resident contacts a worker |
| 5b Resident: ask | Resident, worker | Post an issue → worker job board → offers | Worker answers a request |
| 5c Resident: hire | Resident, worker | Book → done → review; messages; notifications; top workers of the month | Full job, request to review |
| 6 AI | Resident, worker | Photo → skill, post prefill, Assistant, moderation flags, Sentry, AI rate limits | AI saves typing, safely |
| 7 Mayor & oversight | Mayor, admin, captain | Mayor join, city desk, admin reports/moderation, captain job watch (mayor page moved to 4m) | City-wide view |
| 8 Pilot readiness | Everyone | Native-speaker translation review, Data Privacy Act checks, backup/restore test, cheap-phone load test, full screen-size matrix | Surigao go-live |
| 9 Helpdesk | Helpdesk | Helpdesk role: edits barangay and mayor pages in all cities | After the pilot |

## Working on the design canvas (claude.ai Design artifact)

- Canvas: https://claude.ai/artifact/3PjVBhkeM4azvC14mV38gW (slug `135ed2ba-0420-4d67-89bf-d5e8177b3a3f`). Use the claude-artifacts tools: `list_files` → `read_file` (`paths` saves to disk) → edit → `publish_files` (mode `patch`, `base_version` = latest version).
- Read `SKILL.md` and `artifact-type/reference/format.md` on the canvas before editing artboards.
- Always re-read a file (and `project/canvas.json` before layout changes) right before editing: the user edits and moves artboards by hand.
- **Quirk:** `publish_files` only attaches files inside this project folder. Stage edited files in `.canvas-sync/project/`, publish, then delete `.canvas-sync/`.
- All sign-in screens (desktop and `m-*` phone frames) come from two shared components: `project/Auth.dc.html` and `project/Join.dc.html`.
- To see a drawing before publishing: `bash design/canvas-tools/shot.sh <file.dc.html> <out.png> <W> <minH> [props] [state] [containerW]` renders the artboard (holes, `sc-if`, `sc-for`, `dc-import`; not the real runtime) and screenshots it full-height with headless Edge. State for an imported child: `{"__child":{"Join":{"i":3}}}`. Use `containerW` (360/440) for phone widths: headless Edge can't make a window that narrow.
- Dusk artboards size with container units (`cqi`/`cqh`), not `vw`/`vh`: the canvas resolves `vw`/`vh` against the artboard, not the phone. Restyled `m-*` frames make `.sp-screen` a size container named `phone`; elements marked `data-hero-extra` hide inside it. Sign-in `m-*` frames dropped the old phone rules (they match old inline styles). App-page `m-*` frames keep them, from `design/canvas-tools/phone-rules.css` (headings ≥40 px shrink to 28 px for Poppins).
- Start screens are built from `design/canvas-tools/src/*.src.html` by `build.js` (shared head, sky, skyline, header, footer). Edit the source and rebuild rather than the published file, unless the user has hand-edited it on the canvas (then merge their edit into the source first).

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
| Database and file storage | Supabase (Postgres 17, Storage, PostGIS), Singapore region; Supabase CLI as a dev dependency (local stack in Docker, migrations, pgTAP) | CLI 3.5.0; supabase-js 2.120, @supabase/ssr 0.12 | agreed |
| Sign-in | Clerk for now (pre-investor stage), connected to Supabase as a third-party sign-in provider. Sign up with **email or mobile number**. **Two-step required for every user** (Clerk "Require multi-factor authentication"): authenticator app (e.g. Google Authenticator) recommended, SMS code as fallback, backup codes always. Admin, mayor and captain: authenticator app only (accounts that approve people). Residents and workers set up 2-step as a sign-up step. MFA needs a paid Clerk plan. Planned switch to Better Auth + a PH SMS gateway after investor approval | @clerk/nextjs 7.11 | agreed |
| Email | Resend | 6.42 | agreed |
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
- **Roles:** resident, worker, captain, mayor, admin; later the mayor's office editor `city_editor` (one city; before the MVP) and helpdesk (all cities, after the pilot). Captains see only their barangay; mayors and mayor's office editors only their city. Kagawads, vice mayors and councilors are page content, not accounts.
- **Sign-in is swappable.** Only `src/server/auth/` imports Clerk on the server (plus `clerkMiddleware` in `src/proxy.ts`, and the Clerk UI pieces under `src/components/auth/`). Everything else calls our own functions (`getCurrentUser()`, `requireRole()`, etc.). Roles and barangay/city assignments live in Supabase, keyed by our own user id, not Clerk's. This keeps the later move to Better Auth to one folder plus a user migration.
- **No hard-coded text in components.** Every user-facing string comes from the `en` / `tl` / `ceb` message files.

## Decisions log

Newest first. One line each: date, decision, reason.

- 2026-12-16: Resend is parked (user, session 11: "later"): no email service until a story needs one. Phase 2's kickoff decides how captain invites go out (un-park Resend, or the admin passes the code on by hand).
- 2026-12-16: A replaced official is **never deleted**: the election hand-over (story 2.4) ends the old captain's or mayor's row with an end date and adds the new one in the same transaction (user, closes the open question). Reason: an audit trail of who was official when, and who approved which worker. Story 2.4's migration adds `ended_at` (and who ended it); the four official indexes from `20261216045652` get `and ended_at is null`, and the unique `(user_id, role, barangay_id, city_id)` covers current rows only, so a re-elected official can be added again. RLS and `requireRole()` treat an ended role as no role.
- 2026-12-16: MVP plan (user, session 11; [docs/roadmap.md](docs/roadmap.md)): presentation on **29 January 2027** with Phases 1–4, the mayor page and 5a; the rest Feb–Mar; if the date moves earlier, cut 5a first, then the mayor's office editor. Phase 2 becomes "Captain & officials" (stories 2.1–2.5). Reason: a working chain admin → captain → worker → public → resident is what the presentation needs; the AI and hiring phases can follow.
- 2026-12-16: The presentation shows working MVP flows on skillspinas.com; screens not built yet are shown from the canvas Tour, not as demo shells in the app (user chose this over building all ~89 screens with sample data first). Reason: no throwaway UI, and Jan 29 holds.
- 2026-12-16: Officials are kept by the admin: the admin replaces a captain or mayor at once after an election and edits the kagawads (barangay page) and the vice mayor and councilors (mayor page); those are **page content, not accounts** (user). Reason: they approve nothing, so accounts would only add sign-ins to protect.
- 2026-12-16: New role **mayor's office editor**, `city_editor` in the database (one city; name agreed by the user) updates the mayor page, or the admin does it on their behalf; the mayor page and its editor move from Phase 7 to before the MVP (phase 4m). New role **helpdesk** (all cities) edits barangay and mayor pages, last phase after the pilot (user). Reason: a live mayor page shows the city's support at the presentation; the mayor's own sign-in can wait.
- 2026-12-16: Officials' photos only with consent, location data (EXIF) stripped, resized, public on the pages (user). New public pages About, Privacy, Terms and Tour, each in the phase that first needs it; Privacy and Terms before the first public sign-up that collects personal data.
- 2026-12-16: Every Vercel build checks the Supabase values (`deploySupabaseEnvProblem()`): https, not this machine, a publishable key that isn't the local stack's, never a secret key. Reason: production ran with `.env.local`'s local-stack values from 2026-12-11 to 2026-12-16 unnoticed (e2e runs against the local stack, so nothing tested the deployed site's database); the user found it when the admin authenticator setup failed.
- 2026-12-16: A person is captain of **one** barangay only and mayor of **one** city only, also in the database (same migration as the 2026-12-14 rule; user). A worker is registered under one barangay in one city only: a database rule on the worker profile in Phase 3 (user). Officials change after elections every 3 years, so the admin must be able to replace a captain or mayor at once: a Phase 2 admin action that removes the old row and adds the new one in one transaction, and turns a duplicate-key error into a translated message.
- 2026-12-14: Focus ring = **night on light surfaces, white on the dusk sky** (user approved "night on light"; white instead of coral on dark because coral is 2.3:1 on the sky's teal-3 and 2.6:1 on white, under WCAG 2.2's 3:1; white is ≥6:1 on every part of the sky behind content, night 14.9:1 on white). Default `:focus-visible` is night; `.on-dark` (SkyShell) makes it white; `.on-light` (cards, footer on the sunset) makes it night again. An e2e checks both colours.
- 2026-12-14: One captain per barangay and one mayor per city as a database rule (user, closes the open question from story 1.2's review). Built in [supabase/migrations/20261216045652_one_captain_per_barangay.sql](supabase/migrations/20261216045652_one_captain_per_barangay.sql) (partial unique indexes on `barangay_id` where captain and `city_id` where mayor; tests in `supabase/tests/user_roles_officials.test.sql`).
- 2026-12-14: Slice 1.5.1 design (user approved; canvas `1797250623-878a`, `1797256727-ad29`). The recovery page's tabs are links with the tab in the address (`?tab=authenticator`, kept by the language switch), so the login's 2-step step can link "Lost your authenticator?" straight to it. "Lost my authenticator" is guidance only (no Clerk call): a backup code, or ask another admin. Its chip says "Contact another admin" (not "Waiting for another admin": nothing is sent). **Clerk counts setting up an authenticator as setup, not as a 2-step sign-in** (`fva[1] = -1`): on a device Clerk already trusts (no Device Trust emailed code, e.g. after another admin removed the authenticator) the console would refuse the new session. Then the sign-in signs out after the backup codes and asks to log in again with the new code (`after-setup.ts`, `?reason=authenticator-set-up`); a first sign-in on a new device is unchanged (the emailed code counts).

- 2026-12-14: Slice 1.5.0 (user approved the canvas `AdminRecover` with 15 instead of 8 characters; canvas `1797237028-dd1c`). The admin password reset is its own page, `/{locale}/admin/recover` (open to signed-out visitors in the proxy, never a return path), and the 2-step code step is one component shared with the sign-in (`SecondFactorForm`), not a hand-over to the login page (a hidden page keeping old state is the 1.4.0 bug). An admin whose first sign-in isn't finished is sent to the login after the new password ("Your new password is saved…"), which does the emailed code or the authenticator setup. The email step never reveals an account: Clerk answers that depend on the account (not found, Strict's identifier-incorrect, locked, no password strategy, access not allowed) carry on to the code step with no reset behind it; every other answer (rate limits, bot protection, offline, unknown codes) stops with its message (`recover-start.ts`). Accepted risk: the new password is saved before the 2-step code (Clerk's order), so someone in an admin's mailbox can change the password and sign out their sessions, but can't get in without the authenticator. A lockout on the reset's 2-step step is shown there, with its end time. Clerk (user, dashboard): password **minimum 15**, compromised-password check on, no strength or character rules; user enumeration protection **Strict**. No strength meter (canvas has none; zxcvbn ≈400 kB). Reason: long + breach check is the current guidance, and Strict makes Clerk as quiet as our screens. Story 1.5 slices (user): 1.5.0 forgot password, 1.5.1 lost authenticator screen + runbook (closes #14).
- 2026-12-11: Slice 1.4.3 (user approved the approach). Return path: the proxy sends a signed-out visit to an admin page to the login with `?next=<path>`; the login page checks it with `safeReturnPath()` (`src/server/auth/return-path.ts`: only `/{en,tl,ceb}/admin/*`, never the login, rewritten to the current language) and the sign-in goes there, else the console. Ended session: one first-party marker cookie `sp_admin` (no personal data, HttpOnly, SameSite=Lax, 7 days = Clerk's maximum lifetime) **set by the sign-in and cleared by Sign out through Server Actions**, never by the proxy (Clerk refreshes the page while signing out and that request still carries the session, so a proxy-set marker came back); the proxy only reads it (`?reason=expired`) and the login clears it when no one is signed in. Reason: Clerk can't tell an expired session from a first visit (both arrive with no session). Deep-link e2e uses `/en/admin?probe=1` until story 1.6 adds a second admin page. No canvas change (one message in the existing line). Clerk sessions (user): maximum lifetime 7 days, **inactivity timeout 120 minutes** (instance-wide; revisit in Phase 3).
- 2026-12-11: Slice 1.4.2. Clerk lockout set to 5 failed sign-ins / 1 hour (user, in the Clerk dashboard; recorded in phase-1.md; revisit in Phase 3). A pending session may be checked for its role (`mayHaveRole()`, `auth({ treatPendingAsSignedOut: false })`) only to refuse a non-admin before 2-step setup, never to open a page; the server ends that session. Every `clerk.signOut()` on our pages passes a `redirectUrl` (Clerk's default goes to `/`). Reason: the admin login shouldn't walk a non-admin through authenticator setup (a convenience, not a security boundary: `requireRole()` and RLS remain the gate), and a refusal must stay on the login with its message.
- 2026-12-11: The admin login stays at its plain address `/[locale]/admin/login` (not hidden, no IP allow-list) (user). Reason: protection comes from invite-only Clerk, no sign-up, admin role only via `admin:create` (secret keys) and the server checks; the page is unlinked and noindex. Revisit if attacks on it show up.
- 2026-12-11: Client components that hold a flow (sign-in, forms) reset their state in a `useLayoutEffect` cleanup. Reason: with Cache Components, Next keeps visited pages hidden (React `<Activity>`) with their state; the admin login reappeared on its last step after signing out (found in 1.4.0).
- 2026-12-11: Stories are built in numbered slices (one PR each, fits one session), not one large PR per story (user). Reason: story 1.3 was one large PR and the session hit its context limit mid-build. Story 1.4 slices: 1.4.0 password + authenticator code, 1.4.1 backup code, 1.4.2 error/lockout/non-admin messages, 1.4.3 safe return path + expired session.
- 2026-12-11: Backup codes during first sign-in: Clerk ends the setup task as soon as the authenticator code is accepted, so "I've saved these" is a **UI-only** rule (the server can't enforce it). A `sessionStorage` flag (Clerk user id, no codes) keeps the admin on the backup step after a reload, language switch or back button, and a new set replaces the old one there (`user.createBackupCode()`); leaving the page asks first. Reason: Clerk shows codes only once and recovery (story 1.5) isn't built yet.
- 2026-12-11: No `Cross-Origin-Embedder-Policy` (closes the question deferred to story 1.3): require-corp would make Clerk's script and bot-protection frame depend on headers we don't control, and no page needs cross-origin isolation.
- 2026-12-11: CI e2e gets the Clerk **development** keys as repository and Dependabot secrets, only on the build and test steps (never `npm ci`). Accepted risk: code in a same-repo or Dependabot PR could read the dev key (test data only; Dependabot waits 7 days). A Vercel build fails if the Clerk publishable key is missing.
- 2026-12-11: Story 1.3 build. Clerk runs only on `/{en,tl,ceb}/admin/*`: the proxy calls `clerkMiddleware` there only, `ClerkProvider` sits in the admin layout (`dynamic`, `telemetry={false}`), and the sign-in CSP (Clerk hosts) applies to those paths only; public pages stay static with no Clerk script. Reason: smaller pages and no third-party script where nobody signs in. Admin pages are partly prerendered (static shell + dynamic part) and send `X-Robots-Tag: noindex` and `no-store`.
- 2026-12-11: `requireRole()` checks the role in Supabase, a verified second factor (`fva`), an authenticator on the account and **no phone number** on admin accounts; on any failure it revokes the Clerk session and sends the user back to the login with a generic message. Denials log our user id and the reason only (no email, no Clerk id).
- 2026-12-11: Admins are created only by `npm run admin:create` (Clerk user with email only + Supabase `admin` role, rolled back together on failure). The Supabase secret key is typed into the shell for that run, never stored in `.env.local`. Clerk access mode is invite-only, so nobody can sign up as an admin.
- 2026-12-11: e2e tests run against the **local** Supabase stack (third-party auth with the Clerk dev domain in `supabase/config.jsonc`) and the Clerk dev instance in test mode; each test creates and deletes its own throwaway `+clerk_test` accounts and computes TOTP codes with `otpauth`. CI runs the stack on the runner and Playwright in the pinned container on the host network; Clerk test keys are repository secrets. Reason: no shared test admin whose secret could leak, and the hosted dev data stays clean.
- 2026-12-11: New packages pinned with `npm install --before=<7 days ago>` (same 7-day rule as Dependabot): `@clerk/nextjs` 7.11.0, `@supabase/supabase-js` 2.120.0, `qrcode.react` 4.2.0, `zod` 4.6.7; dev: `@clerk/backend` 3.36.0, `@clerk/testing` 2.3.13, `otpauth` 9.6.0. `standardwebhooks` raised to 1.4.2 in the lockfile (moderate `@stablelib/ed25519` advisory via `@clerk/backend`).
- 2026-12-11: If `supabase start` pulls a PostgREST image that doesn't exist, delete the git-ignored `supabase/.temp/rest-version` (a stale cache from `supabase link`).
- 2026-12-11: Admin first sign-in drawn on the canvas (user, story 1.3; version `1796971944-b84f`): new artboards `AdminFirstLogin` + `m-AdminFirstLogin` from a `first` option on the admin variant of `Join` (5 steps: email and password, emailed code, authenticator, backup codes, signed in). Backup codes get their own step **after** the authenticator code, with a required "I've saved these". No Back button once setup starts. Reason: Clerk returns the backup codes only when the code is verified (`verifyTOTP` → `backupCodes`). The shared `Auth` / `TwoFactor` screens still show the codes beside the code box: align them when residents and workers sign up (Phase 3).
- 2026-12-11: Clerk Device Trust stays **on** (user, story 1.3). It asks for an emailed code at a password sign-in on a new device while 2-step isn't set up, which for us means only an admin's first sign-in; the first-sign-in flow handles `needs_client_trust` with the same 6-digit code screen. Reason: otherwise a password leaked before setup would let someone register their own authenticator. Once 2-step is on, MFA takes precedence and Device Trust never fires.
- 2026-12-10: Places (story 1.2) from PSA PSGC as of 30 September 2026 ([docs/data/places.md](docs/data/places.md)). The import script is standard-library Python (an .xlsx is a zip of XML: no new package); the source file is downloaded by hand (PSA's site blocks bots) and not committed, its SHA-256 is recorded. Names exact except trimmed edge spaces. Accent-insensitive search via a generated `search_name` (`lower(translate())`, no `unaccent` extension). `user_roles` scope: captain → barangay, mayor → city, others none (check constraint), unique `(user, role, barangay, city)` NULLS NOT DISTINCT. The Supabase-backed places source comes in story 1.6, its first caller. PSA's terms require crediting PSA on public pages: a Phase 4 criterion.
- 2026-12-10: The Supabase CI token also needs **Connection pooling: Read only**. Reason: GitHub runners have no IPv6, the direct DB host is IPv6-only, and without that permission `supabase link` silently saves no IPv4 pooler address (first deploy failed; `db-deploy.yml` now names the fix).
- 2026-12-10: Vercel connector: the claude.ai Vercel connector is signed in; its write tools (and those of the project `vercel` server) are blocked by verb globs in each person's `.claude/settings.local.json` deny list (deny beats allow; denied tools disappear from context).
- 2026-12-10: Database baseline (story 1.1): users, user_identities, user_roles with RLS (read own / admin reads all, no client writes); admin = `admin` role + verified second factor (`fva[1] >= 0`) + non-pending session; helpers in private schema `app`; default privileges revoked so nothing is exposed until a migration grants it (matches the hosted project setting). Role scope columns move to story 1.2 with the places tables. The default-privilege revoke on functions is **global** (every schema): each new function needs an explicit `GRANT EXECUTE`. Keep extensions (e.g. PostGIS) in the `extensions` schema. `service_role` gets explicit table grants (bootstrap script only). The deploy secrets live in the GitHub Environment `dev-database` (deployment branch: `main` only); the deploy job installs the CLI with `supabase/setup-cli` (no `npm ci` next to the secrets). Local stack on ports 553xx (another project's stack uses the defaults). Migrations reach skillspinas-dev only via `db-deploy.yml` on merge.
- 2026-12-10: Story 0.4 (#22) added to Phase 1 (user approved): next-intl `localeCookie: false`, COOP and CORP `same-origin`; COEP deferred to story 1.3. Reason: the first ZAP run flagged the unused cookie and missing isolation headers; fewer cookies also suits the Data Privacy Act.
- 2026-12-10: Vercel `repository_dispatch` Events turned on (Project → Settings → Git); `deployment_status` Events stays off. Reason: both were off, so the ZAP workflow never started.
- 2026-12-09: Vercel MCP added as a project connector (`.mcp.json`). Reason: Vercel moved Deployment Protection under the Security sidebar and the docs index still showed the old path; the official connector reads live docs and project settings.
- 2026-12-09: ZAP baseline runs the pinned ZAP image directly from a `repository_dispatch` (`vercel.deployment.success`) workflow, previews only, not `zaproxy/action-baseline` on `deployment_status`. Reason: Vercel recommends dispatch over `deployment_status` (both are per-project toggles in Settings → Git); the action can't set artifact retention and uses the floating `:stable` image; dispatch runs use `main`'s workflow, so a PR can't change its own scan. The bypass secret goes only to a `skills-pinas` preview whose commit is a branch head in this repo (never a fork). Accepted findings live in `.zap/rules.tsv` as INFO with reasons.
- 2026-12-09: Static CSP built in `src/server/security/csp.ts` (story 0.2): no nonces, `script-src 'unsafe-inline'` for Next's inline bootstrap, `'unsafe-eval'` in development only, `upgrade-insecure-requests` in production only (LAN phone testing), third-party hosts added only by the story that uses them. Reason: a nonce CSP forces per-request rendering and undoes Cache Components. Integrity-hash spike later.
- 2026-12-09: Phase 1 stories approved ([docs/phases/phase-1-stories.md](docs/phases/phase-1-stories.md), issues #7–#15, milestone "Phase 1 — Admin & places"). A shared definition of done sits in the stories file; issues list only story-specific criteria.
- 2026-12-09: Dependabot ignores `typescript` minor and major updates (typescript-eslint 8.75 supports TS `>=4.8.4 <6.1.0`; tracking typescript-eslint#10940) and `@types/node` major updates (must match the Node 24 pin). Closed Dependabot PRs #3 and #4. Patch updates (and `@types/node` minors) still arrive. Known harmless install warning: `eslint-config-next` 16.5.1 bundles `eslint-plugin-import`, whose peer range stops at ESLint 9 (we run 10); lint works, goes away when Next updates it.
- 2026-12-09: Phase 1 kickoff signed off ([docs/phases/phase-1.md](docs/phases/phase-1.md)): 9 stories (Vercel previews, static CSP, ZAP, database baseline, Surigao del Norte places, first admin sign-in with authenticator setup, returning sign-in, admin recovery, admin barangay list). Phase 1 builds the admin sign-in path only; public log-in, sign-up and SMS move to the phase of the role that needs them.
- 2026-12-09: Custom sign-in screens (Clerk hooks + next-intl), not Clerk's prebuilt components. Reason: Clerk has no Tagalog or Bisaya localization, and the canvas design is custom.
- 2026-12-09: Admin = authenticator only is enforced by giving admin accounts no phone number plus a server check, and admin RLS requires a verified second factor (`fva`) and a non-pending session. Reason: Clerk tokens don't say which second factor was used.
- 2026-12-09: Two admin accounts from day one; admins keep backup codes. Reason: "another admin resets 2-step" needs a second admin; one lost phone must not lock the platform.
- 2026-12-09: Vercel Hobby while building, Pro before the pilot. Clerk development instance (MFA free there) until pilot readiness, then production + Pro.
- 2026-12-09: Places = all of Surigao del Norte from the latest PSA PSGC list, loaded by migration. Map coordinates/PostGIS deferred until a map needs them.
- 2026-12-09: Sign-in e2e tests use the real Clerk development instance in test mode (no real email/SMS); unit tests use fakes.
- 2026-12-09: ZAP baseline is report-only at first, a required check once tuned (target end of Phase 2). Migrations apply to the hosted dev database on merge to `main`; previews share it.
- 2026-12-09: Admin login at `/[locale]/admin/login`. "Trust this device for 30 days" decided in Phase 2, never for admins.
- 2026-12-09: SkillsPinas gets its own Clerk application, Supabase organisation + project and Vercel project, separate from the user's other project in the same accounts ([docs/setup/accounts.md](docs/setup/accounts.md)).
- 2026-12-08: Skyline v4 (canvas `1796748722-4879`): smaller palms, lower Mayon, height follows the width. Reason: on screens wider than 1440 px the fixed-height skyline sliced off the palm crowns and the volcano peak (user report).
- 2026-12-08: Branch protection on `main`: PR required, all CI checks required (6 since 2026-12-10, with "Database: migrations and RLS") and up to date, applies to admins, linear history, no force-push/deletion, conversations resolved. Repo allows squash merge only and deletes merged branches. Required approvals = 0 because Claude and the user push as the same account (GitHub blocks approving your own PR).
- 2026-12-08: Every phase starts with a kickoff (scope, technologies, workflow chart) before any stories or code (rule 7a).
- 2026-12-08: Tailwind CSS confirmed by the user.
- 2026-12-08: Roadmap approved (see "Roadmap"): phases ordered by the role chain admin → captain → worker → public → resident → AI → mayor → pilot, so each phase ends with something a real user can do. Mayor stays in Phase 7 (user, 2026-12-08): nothing depends on the mayor, and the showcase is the complete package including AI.
- 2026-12-08: Build feature by feature, planned phase by phase: each phase is agreed with the user (scope, stories, acceptance criteria) before any code; one story per PR; never build several features in one go.
- 2026-12-08: TypeScript 6.0.3, not 7: typescript-eslint (used by Next's ESLint config) supports TypeScript < 6.1 only; TS 7 also has no compiler API yet. Revisit when typescript-eslint adds TS 7.
- 2026-12-08: Locale in the URL (`/en`, `/tl`, `/ceb`), read with `next/root-params` so pages stay static with Cache Components. `/` always opens `/en` (browser-language detection off: PH phones send `fil-PH`, which doesn't match `tl`). Unknown paths show a translated 404.
- 2026-12-08: GitHub Actions pinned to commit SHAs and Dependabot waits 7 days before new releases (supply-chain safety; flagged by Semgrep).
- 2026-12-08: Commits use the GitHub noreply address (`rad-code05`) so no personal email is published while the repo is public.
- 2026-12-08: Pilot starts in Surigao (Surigao City, Surigao del Norte; matches the canvas sample data).
- 2026-12-08: Repo starts **public**, switches to **private around 2026-12-29** (3 weeks). Anything pushed while public may be copied forever: no secrets (gitleaks in CI + local pre-commit), sample data only, no open-source licence (all rights reserved). Semgrep from day one; CodeQL only while public. After the switch, branch protection needs GitHub Pro.
- 2026-12-08: Agile workflow: user stories with acceptance criteria in GitHub Issues; every PR documented (template + CHANGELOG); squash and merge.
- 2026-12-08: Handoff to HANDOFF.md only at 80–85% context, not after every PR.
- 2026-12-08: Rate limits on sign-in, SMS, posting and AI. Sentry for errors and AI issues, added before the pilot goes live.
- 2026-12-08: Web app (PWA) for all phones now; React Native decision later. Dusk is the theme.
- 2026-12-08: Main home hero gets the dusk sky + skyline, for a first impression consistent with sign-in.
- 2026-12-08: Whole canvas restyled to Dusk; app pages use a light surface (`#F6F8F7`, white cards) under the night header. ThemeDusk reference header updated to icon + wordmark so the reference matches the header rule. AI helper robot is coral (red is reserved for errors).
- 2026-12-08: App headers use icon (sun + hut tile) + `skillspinas.` wordmark; full 7-person mark only on splash, sign-in hero, about and print. Reason: the full mark is unreadable below 60 px.
- 2026-12-08: New visual theme "Dusk" approved (user found the old theme too close to a previous project). Inspired by the mood of the Agenci ThemeForest template, but original: no template code, layouts or photos copied.
- 2026-12-08: Logo = bayanihan mark (7 carriers, 2 women + 5 men, 3D hut, Philippine sun). Draft; professional refinement + trademark check recommended before investors.
- 2026-12-08: Two-step sign-in required for everyone; authenticator app (Google Authenticator etc.) offered first, SMS fallback, backup codes. Admin = authenticator only.
- 2026-12-08: Sign up with email or mobile number.
- 2026-12-08: Keep Clerk until investor approval, then switch to Better Auth + PH SMS gateway (Semaphore ₱0.56/text vs Clerk's unpublished "market rate"). Sign-in code isolated behind `src/server/auth/` so the switch is contained.
- 2026-12-08: Map tiles must come from a tile provider, not tile.openstreetmap.org (usage policy).
- 2026-12-08: Added a `design-checker` agent: screenshots every touched screen on 8 phones + tablet + desktop in en/tl/ceb; checks icons, fit, and match with the canvas.
- 2026-12-07: Added an independent `reviewer` agent that checks every build before its PR.
- 2026-12-07: Git flow = feature branch → Claude opens PR → user squash-merges. First PR = CI/CD setup.
- 2026-12-07: Languages = English, Tagalog, Bisaya (Cebuano) via next-intl.
- 2026-12-07: Vitest, Claude API, and security checks (npm audit, CodeQL, gitleaks, ZAP) approved; pin latest versions.
- 2026-12-07: First slice after setup = sign-in + roles (log in, sign up by role, two-step, recovery), since every other feature depends on it.
- 2026-12-07: Mobile = responsive web + PWA now. Core logic behind a services layer plus `/api/v1` so a native app can reuse it later.
- 2026-12-07: Maps = OpenStreetMap + Leaflet; free, with radius search done in PostGIS.
- 2026-12-07: Clerk for sign-in, because Supabase Auth has no backup codes.
- 2026-12-07: Stack direction set: Next.js, Supabase, Vercel, Resend, GitHub Actions, Playwright.

## Open questions

- Mayor's office editor (`city_editor`): one editor per city or several? Recommended: one for the MVP. Needed before phase 4m's migration.
- TypeScript 6.1+/7: remove the Dependabot `typescript` ignore rule and upgrade when typescript-eslint's peer range allows it (tracking issue typescript-eslint#10940).
- Around 2026-12-29: make the repo private, remove the CodeQL workflow **and remove "Analyze (JavaScript/TypeScript)" from the required checks on `main`** (or merges block), and decide on GitHub Pro (branch protection on private repos stops working on the free plan). gitleaks-action already has `pull-requests: read` for private repos.
- Vercel Pro: switch from Hobby before the pilot (decided 2026-12-09); pick the date.
- Clerk's SMS price to Philippine numbers (unpublished): ask Clerk before launch.
- Map tile provider (hosted service or self-hosted tiles).
- Per-PR check matrix: recommended 2 phones (360, 430) + desktop in English per PR; full 8 phones × 3 languages nightly and before release.
- SMS-fraud protection beyond rate limits: recommended CAPTCHA before sending SMS and +63 numbers only.
- Data Privacy Act / NPC registration and a Data Protection Officer: check with a lawyer before collecting real IDs.
- Who checks the Tagalog and Bisaya translations (native speakers)?
- Admin first password: `admin:create` sets a password that the person who ran it also knows. Since slice 1.5.0 the new admin can replace it with "Forgot?"; still open: make that a required step after the first sign-in (canvas change), or accept the risk? Raised in story 1.3's review.
- Clerk's password minimum (15) is instance-wide: residents and workers get it too. Revisit in Phase 3 with the lockout and inactivity settings.
- Sign-in hero vs canvas (story 1.3 design check): the full logo mark, drawn skyline and first-sign-in kicker/intro aren't in the app yet, and the console is a placeholder rather than the canvas "done" step. Recommended: a small follow-up story before Phase 2's captain sign-in reuses the shell.
- Pending sessions and "read own" RLS: `app.current_user_id()` ignores `sts`, so a password-only pending session can read the user's own rows (fine for `users`/`user_roles` today; the slice 1.4.2 refusal check relies on it). Decide before Phase 3 whether personal-data tables (address, phone, ID documents) also require `app.session_active()`. Recommended: yes. Raised in slice 1.4.2's review.

## Folders

- `design/brand/` — scripts that generate the logo (`logo.js`) and hero skyline (`scene.js`) SVGs. Source of truth for brand art.
- `design/canvas-tools/` — preview/screenshot (`dcpreview.js`, `shot.sh`), start-screen builder (`build.js` + `src/`), phone-frame restyler (`mframe.py` + `phone-rules.css`), old-theme → Dusk mapper (`dusk.py`). Design tooling only, not app code.
- `.claude/agents/` — `reviewer` and `design-checker` agents.
- `src/app/[locale]/` — pages, one route tree per language. `src/i18n/` — routing, message loading, locale-aware `Link`. `messages/` — all user-facing text (`en`, `tl`, `ceb`). `src/components/` — shared UI. `src/lib/` — pure rules used by both browser and server (`password-policy.ts`: minimum length and Clerk's byte limit, must match the Clerk dashboard). `src/server/` — services and server-only rules (`security/csp.ts` builds the Content-Security-Policy; `places/` lists provinces, cities and barangays; `auth/` is the only server code that imports Clerk: `getCurrentUser()`, `requireRole()`, admin bootstrap, `return-path.ts` (safe return path and the proxy's admin-area rules, pure), `admin-marker.ts` (the ended-session marker cookie); `users/` reads our users and roles; `db/supabase.ts` is the per-user Supabase client; `db/deploy-env.ts` is the pure check next.config.ts runs on Vercel preview and production builds: refuses local-stack, http, non-`supabase.co` or secret Supabase values). `src/components/auth/` — the Clerk sign-in UI pieces: `AdminSignIn` (login), `AdminRecover` (password reset), `AdminLostAuthenticator` ("Lost my authenticator" tab, guidance only), `RecoverTabs` (the recovery page's two tabs, as links), `SecondFactorForm` (authenticator or backup code, shared), `sign-in-ui.tsx` (frame, fields, error line, icons), pure rules with unit tests (`sign-in-errors.ts`, `after-password.ts`, `after-setup.ts`, `recover-start.ts`).
- `docs/roadmap.md` — the MVP plan: scope changes, timeline to 29 January 2027, cut order.
- `docs/architecture.md` — how the parts connect (diagram), the environments (local, CI, preview, production), where each secret lives by name, and what runs on a PR and on a merge.
- `docs/phases/` — one file per phase: kickoff notes (scope, technologies, workflow chart) agreed before its stories. `docs/setup/` — `applications-setup.md` (reusable playbook for setting up any project in shared GitHub/Vercel/Supabase/Clerk accounts) and `accounts.md` (SkillsPinas's own values).
- `supabase/` — `config.jsonc` (local stack; ports 553xx so another project's stack can run alongside), `migrations/` (the only way the schema changes), `tests/` (pgTAP RLS tests), `seed.sql` (empty on purpose). `src/server/db/database.types.ts` — generated types (CI checks they match).
- `docs/runbooks/` — step-by-step procedures for admins (`admin-2fa-reset.md`: resetting another admin's 2-step login).
- `docs/data/` — data sources (`places.md`: PSA PSGC source, counts, terms, refresh steps).
- `e2e/` — Playwright tests (`helpers/accounts.ts` creates and deletes throwaway Clerk + Supabase accounts; `global.setup.ts` gets the Clerk testing token). `scripts/admin-create.ts` — creates an admin (see Commands). `scripts/psgc/` — PSGC → migration script (`source/` is git-ignored, for the hand-downloaded PSA file). `scripts/` — small dev helpers (`vitest.mjs` fixes the Windows lowercase-drive bug; `push-ci-secrets.sh` copies CI secrets from `.env.local` to GitHub without printing them).
- `.mcp.json` — project connectors (MCP); no secrets, sign-in is per person via `/mcp`.
- `.github/` — CI (`ci.yml`), ZAP baseline on previews (`zap.yml`; accepted findings in `.zap/rules.tsv`), CodeQL (`codeql.yml`, delete when private), Dependabot, PR and user-story templates. `.githooks/pre-commit` — gitleaks secret scan.
- Repo: https://github.com/rad-code05/SkillsPinas (public until ~2026-12-29).

## Commands

- `npm run dev` · `npm run build` / `npm start` · `npm run lint` · `npm run typecheck` (`next typegen && tsc --noEmit`) · `npm test` (Vitest) · `npm run e2e` (Playwright; build first) · `npm run check` (lint + types + unit).
- Local Semgrep (same as CI): `docker run --rm -v "$(pwd -W):/src" -w /src semgrep/semgrep:1.188.0 semgrep scan --error --metrics=off --config p/default --config p/typescript --config p/react --config p/nextjs --exclude design` (prefix `MSYS_NO_PATHCONV=1` in Git Bash).
- Database (Docker running): `npx supabase db start` · `npx supabase db reset` (rebuild from migrations + seed) · `npx supabase test db` (pgTAP) · `npx supabase migration new <name>` · `npx supabase gen types typescript > src/server/db/database.types.ts` (Git Bash, not PowerShell: its `>` writes UTF-16; commit the result) · `npx supabase stop`. Hosted dev DB: never by hand; `db-deploy.yml` runs `db push --remote` on merge. There is no check against the hosted DB before merging: CI's local `db reset` + pgTAP is the check, and the deploy job's log shows what it applied. `db push --remote --dry-run` doesn't work from a laptop: without `SUPABASE_DB_PASSWORD` (removed on purpose, see next line) CLI 3.5 creates a temporary login role with write access, which our token isn't allowed to do (`database_write` missing, seen 2026-12-16).
- CI secrets: fill `.env.local`, then `bash scripts/push-ci-secrets.sh` (Git Bash; writes to the `dev-database` environment). Then remove `SUPABASE_DB_PASSWORD` from `.env.local` (keep it in the password manager): the CLI reads `.env.local`, and without the password nobody can push migrations by hand from a laptop. Claude never runs `--remote` except with `--dry-run`.
- If Vitest fails with "Cannot find native binding" (an npm optional-dependency bug, usually after `npm uninstall`): `rm -rf node_modules && npm ci` (keeps the lockfile). Don't let `npm install` rewrite the lockfile on Windows: it drops other platforms' packages; regenerate it in Linux instead: `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/app" -w /app node:24 npm install --package-lock-only --ignore-scripts <pkg>`.
- Create an admin: `npm run admin:create -- --email <email> --name "<name>"` (PowerShell 7; steps and the hosted-database settings in [docs/setup/accounts.md](docs/setup/accounts.md) "Admin accounts"). Local e2e needs the local stack running (`npx supabase start -x studio,imgproxy,storage-api,realtime,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta`) and `.env.local` pointing at it.
- Places data from PSA PSGC: `python -I scripts/psgc/psgc_to_migration.py <PSGC datafile.xlsx> <10-digit province code> <supabase/migrations/new.sql>` (steps in [docs/data/places.md](docs/data/places.md)).
- Brand previews: `node design/brand/logo.js <out.html>` and `node design/brand/scene.js <src.dc.html> <dst.dc.html> <preview.html>`.
- Build Dusk start screens: `node design/canvas-tools/build.js <ThemeDusk.dc.html> design/brand/logo.js design/canvas-tools/src <outProjectDir>`.
- Restyle a phone frame: `python design/canvas-tools/mframe.py <in m-X.dc.html> <out> <bottomBarColour> <pillColour>`.
- Map an old-theme screen to Dusk: `python design/canvas-tools/dusk.py <in.dc.html> <out.dc.html>` (prints `LEFT …` if old tokens remain).
