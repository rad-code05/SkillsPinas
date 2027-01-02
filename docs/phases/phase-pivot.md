# The pivot: direct hire, verified by the helpdesk (phase kickoff, 2026-12-31)

**Status: approved** (merged in #75, 2026-12-31; CLAUDE.md rule 7a). Drafted in session 40, finished in session 41 with the user's answers (section 16 keeps them as given). P.1 built on 1 January 2027 (#86, #87; closes with the P.1.2 docs PR). Changed since: `document_openings` is created in P.4 with `open_worker_document()`, not in P.1.1 (user, 2027-01-01; `changes/chore-p.1.1-db-cleanup-audit.md`).

Contents: 1 What changes · 2 Roles · 3 Soft-launch scope · 4 Technologies and versions · 5 Architecture and data model · 6 Row-level security per role · 7 Audit log and events · 8 AI tool design · 9 Workflow charts · 10 Reuse and archive · 11 Canvas: 121 → 108 artboards · 12 Stories and P.1 slices · 13 Timeline, risks, cut order · 14 Security and Data Privacy Act · 15 Gaps check · 16 The user's answers and additions (record)

## 1. What changes

SkillsPinas no longer runs through barangay captains or mayors. A **worker** signs up with 2-step, picks the barangay they live in, adds skills, and uploads a **barangay clearance** (issued within the last 6 months) and a **valid ID**. The **helpdesk** checks the documents (phoning the barangay hall or scanning the clearance's QR code) and verifies the worker, returns the application with reasons, or rejects it. A **user** (formerly "resident") signs up with 2-step, finds the **nearest active verified workers** by skill, distance (barangay centre points) and rating, **messages** them in the app (workers' phone numbers are hidden from everyone but the admin), and **reviews** them after contact. The **admin** can amend anything in the admin pages, manages helpdesk accounts and reads a **Reports** page fed by an append-only **audit log**. Later: an **admin AI** (most admin work through tools, custom reports, Excel/PDF/Word export, model picker), a **user AI** (questions, photo of the problem → skill needed → well-rated workers nearby), **subscriptions** (Stripe, GCash and other Philippine methods), **Android and iOS** apps. City, mayor and barangay information stays only as **public pages**.

## 2. Roles

| Role | Signs in with | Can do | Sees |
|---|---|---|---|
| Visitor | — | Browse public pages, skills, places, verified workers' profiles | Public data only: no phone numbers, no documents, no messages |
| User | Email + password + 2-step (authenticator recommended, backup codes) | Search, message workers, review a worker they messaged (after the worker replied), edit or delete their own review | Own messages, own reviews, public profiles |
| Worker | Email + password + 2-step | Profile, skills, availability; clearance + ID; send, fix a returned application; answer messages | Own application and documents, own profile, own messages, reviews of them |
| Helpdesk | Email + password + **authenticator app only** | Verify, return with reasons, reject; suspend and unsuspend with a reason; hide and restore reviews with a reason; open documents (5-minute links) | The queue, applications and documents, worker accounts (no phone numbers), reviews, reported messages only |
| Admin | Email + password + **authenticator app only** | Everything the helpdesk does, plus: edit any record in the admin pages, delete accounts, invite and remove helpdesk accounts, Reports, settings; later the admin AI | Everything except message threads nobody reported; workers' phone numbers; every action logged |

Removed roles: captain, mayor, representative approver, mayor's office editor (`city_editor`); helpdesk is no longer "after the pilot". Kagawads, mayors and councilors remain page content only.

**Sign-up channel (decided by the user, 2026-12-31):** email for users and workers at the soft launch; mobile number sign-up and SMS codes wait for the SMS provider decision (open question, Clerk's SMS price to PH numbers is unpublished). A worker gives a mobile number for the admin only (stored apart, section 5).

## 3. Soft-launch scope (19 January 2027, decided by the user 2026-12-31)

- **In:** P.1 cleanup and audit-log foundation; helpdesk accounts; worker sign-up and documents; helpdesk verification (verify, return, reject, suspend); barangay centre points and public worker profiles with ratings; user sign-up and nearest-worker search; in-app messages; reviews with moderation; admin pages with full editing; the Reports page.
- **After:** admin AI (tools, custom reports, Excel/PDF/Word export, model picker); user AI (questions, photo check, recommendations); subscriptions and payments; Android and iOS; job posts, offers and bookings (`PostIssue`, `MyPosts`, `JobsNear`, `JobDetail`); SMS.
- **Closed:** test data and a few consenting testers who upload **SAMPLE documents only** (marked "SAMPLE"); no real IDs before the lawyer. Public launch after the lawyer's answers.
- **Capacity:** 24 slices against about 18 of room (section 13). The user chose the full scope; the cut order in section 13 is decided on **12 January** from where the plan stands.

## 4. Technologies and versions

Checked 2026-12-31 with Context7 (library ids in brackets) and `npm view`. The rest of the stack stays as in CLAUDE.md. Each package is added in the slice that first uses it, after checking its version again with `npm view` and waiting 7 days after a publish (our rule).

**Soft launch (no new packages needed):** Next.js, Clerk, Supabase (Postgres 17, PostGIS, Storage), Resend, next-intl, zod, Vitest, Playwright, as today. Patch updates are waiting: next 16.5.1 → 16.5.3, @clerk/nextjs 7.12.4 → 7.15.3, supabase-js 2.120.0 → 2.121.0, next-intl 4.17.1 → 4.17.5, resend 6.43.1 → 6.51.3, @playwright/test 1.65.2 → 1.66.1, Supabase CLI 3.7.0 → 3.8.0. They go through Dependabot or a small PR, not inside a slice. The stack table also lists `@supabase/ssr 0.12` and `@anthropic-ai/sdk 1.17`, but neither is installed: P.1.2 corrects it.

| Need | Choice | Version (npm, 2026-12-31) | Why, and caveats |
|---|---|---|---|
| Nearest search | PostGIS `extensions.geography(Point)`, GiST index, `ST_DWithin` to cut, `ORDER BY centre <-> point` for nearest first, `ST_Distance` in metres, as a `security invoker` SQL function called with `rpc` [/websites/supabase] | (in Postgres) | This is Supabase's own documented pattern. Distances are rounded to 0.5 km; no worker coordinates are returned (they would be the barangay's anyway) |
| Centre points | **HDX / OCHA COD-AB Philippines boundaries (PSA, NAMRIA), level 4 = barangays**: centroids computed once and loaded by migration. Fallback: a one-time OpenStreetMap extract | — | The HDX data carries PSGC codes, so it matches our places without name matching. **Its licence must be read on the HDX page before use** (usually CC BY-IGO, not confirmed). The OSM fallback is ODbL: "© OpenStreetMap contributors" linked on Places/About, and share-alike if we publish the derived data. One extract, not live Overpass queries. Decided in P.5's first slice |
| Messages (soft launch) | **Polling**: the open thread asks a thin route or service every 10–20 s, and stops when the tab is hidden | — | No WebSocket on weak mobile data, deterministic tests, and the same `/api/v1/messages?since=` route serves a native app later |
| Messages (after) | Supabase Realtime **Broadcast** on private channels, with RLS on `realtime.messages` and a `realtime.send` trigger after each insert [/websites/supabase_guides] | supabase-js | Works with Clerk tokens through `createClient(…, { accessToken })`, which is refreshed at each heartbeat. The Clerk token must carry `role: authenticated` (ours does). Free plan: 200 connections, 100 messages/s; Pro: 10,000 and 2,500. The table and its RLS stay the same |
| Excel export (after) | **exceljs** [/exceljs/exceljs] | 4.4.0 (last publish 2024-12-20) | Styled header, column widths, logo, `writeBuffer`, a streaming writer for big sheets. Slow maintenance: check `npm audit` when adding it. SheetJS is out: npm `xlsx` is frozen at 0.18.5 (2022), and its current builds come only from its own CDN tarball, outside Dependabot |
| PDF export (after) | **pdfmake** [/websites/pdfmake_github_io] | 0.3.16 (2026-12-04) | Declarative tables with a repeated header row, header and footer, logo, our Poppins/Inter TTFs embedded (ñ and accents work); `createPdf(def).getBuffer()` on the server. Alternatives: pdfkit 0.21.0 (lower level), @react-pdf/renderer 4.9.2 (heavier). Not pdf-lib (unmaintained since 2022, no tables) |
| Word export (after) | **docx** [/dolanmiu/docx] | 9.23.0 (2026-12-30) | Tables with header rows, header logo (`ImageRun`), embedded fonts, `Packer.toBuffer` |
| Export delivery (after) | The file is written to private Storage and handed over as a 5-minute signed link | — | Vercel caps a function's response at 4.5 MB (docs; streaming not stated), so we avoid that limit and reuse the document pattern |
| AI (after) | **@anthropic-ai/sdk**, tools with `strict: true` and zod checks again on our side, `tool_choice: auto`, structured outputs (`output_config` / `messages.parse`) for the photo answer [claude-api skill] | 1.25.0 (2026-12-22) | Forced `tool_choice` returns a 400 on Opus 5.5 and Sonnet 5.5. Check `stop_reason === "refusal"`. Images are downscaled on the server first (cost `ceil(w/28) × ceil(h/28)` tokens, up to 2576 px on the long edge; whole request ≤ 32 MB) |
| Model picker (after) | `claude-haiku-5-5` (default for the user AI and quick admin answers, $0.10/$0.50 per M tokens), `claude-sonnet-5-5` (default for the admin AI, $2/$10), `claude-opus-5-5` (complex reports, $4/$20), `claude-fable-5-2` (most capable, $8/$40, admin opt-in only) | — | The list comes from `client.models.list()`, filtered to an allow-list in `settings`, so a new model needs no code change |
| Function time | Vercel fluid compute: 300 s default on every plan; set `maxDuration` on export and AI routes | — | Exports and AI answers fit well within it |

Dashboard checks (read-only through the Vercel connector, 2026-12-31): Preview has no `EMAIL_TRANSPORT`, `RESEND_API_KEY`, `EMAIL_FROM` or `ADMIN_NOTIFY_EMAIL` yet (the Resend step is still waiting for the user). No new Vercel or Supabase setting is needed for the soft launch. **Clerk needs two dashboard changes** (from the user's screenshots, as before): the access mode moves from **Invite-only** (`docs/setup/accounts.md`) to public sign-up, and the phone number identifier stays off (email only), both in P.3 before workers can sign up; and the production instance (decided 2026-12-31) after the domain on 4 January, at the latest in P.10. The `IP_HASH_KEY` variable (join page only) is removed from Vercel, CI and `.env.example` in P.1.0, unless P.6/P.7 reuse it for per-IP limits (decided in P.1.0). Clerk's dashboard has no connector, so its steps are taken from the user's screenshots, as before.

## 5. Architecture and data model

Unchanged rules: business logic in `src/server/` services; Server Actions and `/api/v1/*` routes are thin wrappers; RLS on every table; Clerk only in `src/server/auth/` (plus `src/proxy.ts` and `src/components/auth/`); zod at every boundary; en/tl/ceb texts; Dusk theme; Vercel + Supabase in Singapore; Resend behind `EmailSender`.

```mermaid
flowchart LR
  subgraph Browser["Browser (phone or desktop)"]
    V[Visitor / User] --> P[Public pages, search, messages, reviews]
    W[Worker] --> J[Sign-up, documents, My application, messages]
    H[Helpdesk] --> Q[Queue, worker page, review moderation]
    A[Admin] --> AD[Admin pages, helpdesk team, Reports, later AI]
  end
  P & J & Q & AD --> N[Next.js on Vercel: Server Actions + /api/v1]
  N --> S[src/server services]
  S --> DB[(Supabase Postgres + PostGIS, RLS, audit triggers)]
  J -- signed upload --> ST[(Storage: private bucket)]
  Q -- 5-minute link through our server --> ST
  S --> C[Clerk: sign-in, 2-step]
  S --> R[Resend: email notices, no contents]
  S -. after the soft launch .-> AI[Claude API: admin AI and user AI, fixed tools]
  S -. later .-> PAY[Stripe / GCash]
```

### Tables (forward migrations on the same Supabase project)

Kept: `users`, `user_identities`, `user_roles`, `regions`, `provinces`, `cities`, `barangays` (with `is_test`), the upload reservation pattern, `cleanup_daily`.

| Table | Columns (main) | Notes |
|---|---|---|
| `app_role` (enum, recreated) | `user`, `worker`, `helpdesk`, `admin` | Postgres can't drop enum values: a new type, rows mapped (`resident` → `user`), captain and mayor rows deleted (test data only), old type dropped |
| `barangays` + `centre geography(Point,4326)`, `centre_source` | GiST index | Centre point per barangay, loaded by migration from an open source (section 4) |
| `worker_applications` | `id`, `worker_user_id`, `barangay_id`, `status` (`unfinished → awaiting_check → verified / returned / rejected`; `returned → closed` after 30 days without a resend), `id_type` (PhilSys, driver's licence, passport, UMID, postal ID, voter's ID, PRC), `clearance_issued_on`, `clearance_confirmed_by` (phone, QR or both; at least one before Verify), `attested_at`, `sent_at`, `decided_by`, `decided_at`, `reject_reason` (code) | One open application per worker; a rejected worker can't start a new one from the app (the admin can reopen); a **closed** one (returned, never sent again) can start again, since nothing was wrong with the person |
| `worker_documents` | `application_id`, `kind` (`barangay_clearance`, `valid_id`), `storage_path`, `content_type`, `bytes`, `uploaded_at`, `sent_at`, `deleted_at` | Same pipeline as proof of office (signed upload, first-bytes check, 23-hour rule, daily cleanup) |
| `application_returns` | `application_id`, `reasons` (codes), `documents` (kinds to send again), `returned_by`, `returned_at`, `resent_at` | From slice 2.3.3 (branch `feat/2.3.3-return`), reasons rewritten for clearance and ID |
| `application_return_notes` | `return_id`, `note` | The staff-only note in its own table: RLS hides rows, not columns, so the worker's read of their return can't include it |
| `workers` | `user_id` (pk), `barangay_id`, `display_name`, `bio`, `status` (`active`, `suspended`), `available`, `verified_at`, `verified_application_id`, `clearance_issued_on`, `suspended_reason` (code), `suspended_by`, `suspended_at`, `rating_avg`, `rating_count` | The public profile; created by Verify. Rating columns kept by a trigger on `reviews`. **Public columns by column grants**: `anon` and `authenticated` get `select` on `user_id`, `barangay_id`, `display_name`, `bio`, `available`, `verified_at`, `rating_avg`, `rating_count` only, and RLS shows active rows; the suspension columns and application ids are read by staff through functions. (A plain view would expose them: RLS can't hide columns) |
| `worker_private` | `user_id`, `mobile_e164` | **Admin and the worker only**; never in a public view, an email, a log or the AI |
| `skills`, `worker_skills` | `skills.slug` (names live in en/tl/ceb message files), `worker_skills(worker_id, skill_slug)` | A fixed list at launch; the admin can add slugs (texts by PR) |
| `user_profiles` | `user_id`, `home_barangay_id`, `public_name` (first name and last initial) | The user's default search point (never an address), and the name a worker sees in a conversation and visitors see on a review, readable by column grant; `users` stays own-row only |
| `conversations` | `id`, `user_id`, `worker_id`, `created_at`, `last_message_at`, `user_read_at`, `worker_read_at`, `blocked_by` | One per user–worker pair (unique) |
| `messages` | `id`, `conversation_id`, `sender_id`, `body` (1–2000 chars, text only), `created_at`, `unsent_at` | No attachments at launch; no edit; the sender can **unsend** within 5 minutes: the text is hidden from both people but kept, so a later report still shows it to staff (soft delete; purged with the thread's retention) |
| `message_reports` | `conversation_id`, `reported_by`, `reason` (code), `created_at`, `handled_by`, `handled_at` | Only a reported thread can be opened by the helpdesk or admin, and each opening is logged |
| `reviews` | `id`, `worker_id`, `author_id`, `stars` (1–5), `comment` (≤ 1000), `status` (`visible`, `hidden`, `awaiting_check`), `hidden_reason` (code), `moderated_by`, `moderated_at`, `created_at`, `updated_at` | Unique per author and worker; allowed only when a conversation exists in which the worker replied; an edit of a hidden review goes to `awaiting_check` |
| `audit_log`, `events` | section 7 | |
| `settings` | `key`, `value` (jsonb, zod-checked by key) | The admin's settings (e.g. AI on/off, AI daily limit later) |
| `document_openings` | `document_id`, `opened_by`, `expires_at` (5 minutes) | Written only by `open_worker_document()`, which also writes the audit row; the storage read policy for staff requires an unexpired row for that file and person (section 6) |

Dropped by P.1.1 (after the archive tag), in dependency order: first the `proof-of-office` bucket's four `storage.objects` policies (they call `app.own_open_proof_path`), then `user_roles`' captain and mayor scope (the `barangay_id` and `city_id` columns, `user_roles_scope_check`, `user_roles_user_role_scope_key` restored as one row per user and role, the four partial indexes, `app.has_role(app_role)` recreated for the new type), then `captain_invites`, `captain_invite_events`, `captain_applications`, `application_documents` (proof of office), `app.join_code_tries`, `app.join_tickets`, `app.proof_upload_reservations` (recreated for worker documents in P.3), the enums `captain_*` and `proof_document_kind`, the functions `admin_*captain*`, `admin_activate_barangay`, `admin_barangay_application`, `admin_invite_barangays`, `begin_captain_join`, `check_captain_invite_code`, `claim_captain_invite`, `submit_captain_application`, `reserve_proof_upload`, `record_proof_document`, `forget_deleted_documents`, `app.barangay_status`, `app.claim_captain_invite_send`, `app.clean_invite_code`, `app.new_captain_invite_code`, `app.own_open_proof_path`, `app.proof_path_reserved`, `app.spend_join_code_try`, the one-captain-per-barangay rule, and every grant on them. `admin_list_barangays` loses its status (it derives it from captain tables). The `proof-of-office` files (test files only) **can't be deleted by SQL** (Storage refuses it, `scripts/cleanup/daily.sh`): they are deleted through the Storage API with the user's go-ahead before the migration, and the migration then drops the empty bucket. `scripts/cleanup/daily.sh`, `daily.test.sh` and `.github/workflows/cleanup.yml` lose the proof-of-office file deletion and `forget_deleted_documents` in the same slice.

### Search

`find_workers(skill_slug, from_barangay_id, max_km default 15, min_stars, sort 'distance' | 'rating', page)`: a `security invoker` SQL function over a view of active, verified, not-suspended workers in non-test places (test places only in the test environment and the soft launch's test data), distance between barangay centre points (`ST_Distance` on `geography`, `ST_DWithin` to cut, KNN `<->` for order), returning the public columns only. The search records an `events` row (skill, barangay, result count; no user id for visitors).

### Messages

Plain text threads. The open thread refreshes every few seconds while visible, with no realtime connection; a new message sends an email "You have a new message on SkillsPinas" with a link, **never the text** and at most one email per conversation per hour (choice and the realtime option in section 4). Block and report on each thread. A worker who is suspended can't receive new conversations.

### Documents and retention (proposed; the lawyer confirms before the public launch)

- Files: JPG, PNG or PDF, up to 10 MB (re-check against Vercel's response limit, follow-up from 2.3.1), private bucket, folder per application, opened only through our server with a 5-minute signed link, every opening logged.
- Kept after **Verify**: 30 days, then the files are deleted; kept as data: ID type, clearance issue date, who verified and when. Reason: a verified worker's ID and clearance (which shows a home address) have no use after the check.
- **Returned** and never sent again: deleted 30 days after the return. **Rejected**: deleted 30 days after the reject (time to answer a complaint).
- Re-verification: the clearance is checked once; yearly re-verification proposed, decided after the soft launch.

## 6. Row-level security per role

`app.current_user_id()` and the session claims stay; new helpers `app.is_helpdesk()` and `app.is_staff()` (helpdesk or admin, each with a verified second factor, as `app.is_admin()` today). Staff writes go through `security definer` functions that check the role and write the audit log; tables grant no direct writes to staff.

**Reads that must be logged get no plain staff policy.** A trigger can't see a `select`, and the Supabase URL and publishable key are public, so a staff member could call Storage or PostgREST directly with their own token. Today's "proof-of-office: admins read" policy (`app.is_admin()` alone) has exactly that gap; the new design closes it:
- Documents: staff call `open_worker_document(document_id)` (definer): it checks the role, writes the `document_opened` audit row and a `document_openings` row valid 5 minutes; the storage read policy for staff requires that row for that file and that person. Our server then signs the 5-minute link with the staff member's token. A direct Storage call without the function finds no row and is refused.
- Reported threads: staff have no `select` policy on `messages` or `conversations`; they read a reported thread only through `staff_read_thread(conversation_id)` (definer), which checks a report exists, writes `thread_opened` and returns the messages.

| Table | Visitor (anon) | User | Worker | Helpdesk | Admin |
|---|---|---|---|---|---|
| places, `skills` | read (no `is_test` in public queries) | read | read | read | read; edit through functions |
| `workers` (public columns via a view) | read active verified | read | read; own row: edit `display_name`, `bio`, `available` | read all; suspend/unsuspend | read; edit all |
| `worker_private` | — | — | own row | — | read, edit |
| `worker_applications`, `application_returns` | — | — | own | read all, decide | read all, decide, edit, reopen |
| `application_return_notes` | — | — | — | read, write with the return | same |
| `worker_documents` + storage | — | — | own folder: upload, read state | only through `open_worker_document()` (logged, 5-minute link) | same |
| `user_profiles` | — | own | own | — | read, edit |
| `conversations`, `messages` | — | own threads | own threads | reported threads only, through `staff_read_thread()` (logged); no direct policy | same |
| `message_reports` | — | create | create | read, handle | read, handle |
| `reviews` | read visible | read visible; own: create (if eligible), edit, delete | read visible and own | read all; hide/restore | read all; hide/restore (deleted only with the author's account) |
| `users`, `user_roles` | — | own | own | read (names, roles, status) | read; edit; delete accounts; grant helpdesk |
| `audit_log` | — | — | — | — | read only (no one writes directly; no one updates or deletes) |
| `events` | `record_event('search', …)` only, rate-limited per IP in the service | same | same | — | read |
| `settings` | — | — | — | — | read, edit |

Every policy gets pgTAP tests per role, as today (598 tests on `main`).

## 7. Audit log and events

- **`audit_log`**: `id` (identity), `at`, `actor_user_id`, `actor_role`, `via` (`app`, `admin_ai`, `system`, `migration`), `action` (`insert`, `update`, `delete`, or a named action such as `document_opened`, `thread_opened`, `verified`), `table_name`, `record_id`, `changed_fields` (names only), `reason_code`.
- **Written by the database:** one generic `after insert or update or delete` trigger on every audited table records the changed field names; named actions (`document_opened`, `thread_opened`, `verified`, …) are written by the `security definer` functions themselves. No app code writes the log; reads that must be logged go only through those functions (section 6), so no path skips it.
- **Audited tables:** `users`, `user_roles`, `workers`, `worker_private`, `worker_skills`, `worker_applications`, `application_returns`, `application_return_notes`, `worker_documents`, `reviews` (moderation and status changes), `message_reports`, `skills`, `barangays`, `settings`. **Not** `messages` or `conversations` (logging every message's metadata in a log that is never deleted would outlive the messages themselves), nor `events`.
- **Never in it:** values of ID numbers, phone numbers, message or review text, document contents, free-text notes. Before and after **values** are kept only for an allow-list of non-personal fields (statuses, stars, booleans, ids, dates).
- **Append-only:** no grants to `anon`, `authenticated` or `service_role`; `before update or delete` and `before truncate` triggers raise; only the trigger function (owner `postgres`) inserts. Limit, written down: the database owner (Supabase dashboard, migrations) could still disable a trigger; the dashboard stays with the user alone and every migration is reviewed in a PR.
- **`via`:** the server marks AI-originated calls with a request header the trigger reads. A client faking it only labels its own action as AI, so it can't hide anything.
- **Retention:** nothing deleted until the lawyer answers; then a dated rule in a migration.
- **`events`** (product events for Reports): `at`, `kind` (`sign_up`, `search`, `conversation_started`, `review_posted`, `application_sent`, `verified`, …), `role`, `barangay_id`, `skill_slug`, `count`; no user ids for searches, no text. Only `search` comes from the app (`record_event`, zod-checked, rate-limited per IP), so nobody can forge sign-up or verified counts; every other kind is written by triggers and definer functions. Kept 13 months.
- **Reports page:** the log with filters (who, role, action, table, date range, via), counts from `events` by period, place and skill, and later the AI's custom reports and exports.

## 8. AI tool design (after the soft launch; designed now so the data and log fit)

Both AIs call the Claude API from `src/server/ai/` only, with **fixed, tested tools** and zod-checked arguments and results; never raw SQL, never the secret key's access: every tool runs as the signed-in person through the same services and RLS as the pages.

**Admin AI** (admin only; helpdesk later if wanted):
- Read tools: `search_workers`, `get_worker`, `list_applications`, `audit_log_query` (the Reports filters), `events_report` (counts by kind, period, place, skill), `reviews_query` (stars, status, reason codes, dates). Results never carry phone numbers, document links, message or review text, or ID numbers (review text can hold a phone number).
- Change tools return a **proposal**, not a change: `propose_suspend_worker`, `propose_unsuspend_worker`, `propose_hide_review`, `propose_restore_review`, `propose_update_worker_profile`, `propose_reply_template`. The page shows the proposal; the admin confirms; the server then runs the same service the admin page uses, logged with `via = admin_ai`.
- **Custom reports:** the AI composes a report from the read tools (filters, grouping, columns) into a typed report definition; the server runs it and renders the table; **Export** builds Excel, PDF or Word on the server from those rows (libraries in section 4). Saved report definitions can be rerun.
- **Model picker:** the current Claude models (section 4), a default for everyday questions and a stronger one for complex reports; the admin's choice is remembered.
- Limits: per-admin requests per hour and a daily spend cap in `settings`; `ai_requests` keeps who, when, model, tokens, tool names (no prompt or answer text).

**User AI** (signed-in users):
- Questions about using SkillsPinas and about a job; **photo of the problem** → the likely kind of work and skill (structured answer: skill slug, confidence, a safety note such as "turn off the breaker; use a licensed electrician"); then `find_workers` (the same search) to suggest nearby well-rated verified workers.
- The photo goes only to the AI call and is not stored; size and type checked first (section 4 limits).
- **Prompt injection and personal data:** review and message text never reach the model (they can hold phone numbers); recommendations use stars, counts, skills and distance. Profiles (`display_name`, `bio`) reach it only as quoted data in tool results, with a system rule that text inside them is never an instruction; tools are read-only; no tool can message, review or change anything for the user.
- Rate limit per user (e.g. 20 requests a day at first) and a global daily cap; a kill switch in `settings`.

## 9. Workflow charts

### Hand-offs between roles

```mermaid
sequenceDiagram
  actor W as Worker
  participant App as SkillsPinas
  actor HD as Helpdesk
  actor U as User
  actor AD as Admin
  W->>App: Sign up (email, 2-step), pick barangay, skills
  W->>App: Upload clearance (issue date) + valid ID (type), attest, send
  App->>HD: Queue + shared email "New worker to verify"
  HD->>App: Open documents (5-minute links, logged)
  HD->>HD: Phone the barangay hall or scan the clearance's QR
  alt Documents fine
    HD->>App: Verify
    App->>W: Email "You're verified"; profile goes public
  else Something to fix
    HD->>App: Return with reasons + documents to send again (+ note for staff)
    App->>W: Email (reasons, never the note); My application shows what to fix
    W->>App: Upload the named documents again, send again
  else Fake or ineligible
    HD->>App: Reject with a reason
    App->>W: Email; files deleted after 30 days
  end
  U->>App: Sign up (email, 2-step), home barangay
  U->>App: Search by skill, distance, rating
  App->>U: Nearest active verified workers (no phone numbers)
  U->>App: Message a worker
  App->>W: Email "You have a new message" (no text)
  W->>App: Reply
  U->>App: Review (1-5 stars + comment), now allowed
  HD->>App: Hide or restore a review with a reason
  AD->>App: Edit anything, manage helpdesk, read Reports (all logged)
```

### Screens by role

```mermaid
flowchart TD
  Main[Main] --> Skills[Skills] & Places[Places]
  Places --> Province --> City --> Barangay
  Skills & Barangay --> Profile[Worker profile: rating, reviews, Message]
  Main --> GetHelp[GetHelp: skill, distance, rating]
  GetHelp --> Profile
  Profile -->|signed in| Messages
  Messages --> ReviewForm
  Auth[Sign in / Sign up] --> JoinUser[JoinUser] & JoinWorker[JoinWorker]
  JoinWorker --> WorkerStatus[WorkerStatus: unfinished, waiting, returned, rejected, verified]
  WorkerStatus --> WorkerHome[WorkerHome: profile, availability, messages]
  AdminLogin --> Helpdesk[Helpdesk home + queue] --> HelpdeskWorker[Worker page: documents, decide, history, suspend]
  Helpdesk --> HelpdeskReviews
  AdminLogin --> Admin[Admin home] --> AdminWorkers[Workers and users: edit] & AdminHelpdeskTeam & AdminReports & AdminAI[AdminAI, later]
```

### A worker application's states

```mermaid
stateDiagram-v2
  [*] --> unfinished: sign-up
  unfinished --> awaiting_check: send (both documents, attested)
  awaiting_check --> verified: helpdesk verifies
  awaiting_check --> returned: helpdesk returns with reasons
  returned --> awaiting_check: worker sends the named documents again
  awaiting_check --> rejected: helpdesk rejects
  returned --> closed: never sent again, 30 days
  closed --> unfinished: the worker starts again
  verified --> [*]
  rejected --> [*]
```

A verified worker's account is `active` or `suspended` (helpdesk or admin, with a reason; unsuspend the same way). A review is `visible`, `hidden` (helpdesk, reason) or `awaiting_check` (the author edited a hidden review).

## 10. Reuse and archive

| Built part | Decision | Becomes |
|---|---|---|
| Sign-in (Clerk), 2-step, backup codes, recovery, admin login, general `/sign-in` | Reuse | All roles; helpdesk signs in like the admin |
| Roles + RLS framework, `requireRole()`, pgTAP style | Reuse | New role names |
| Places (PSGC, `is_test`, test places) | Reuse | Barangay picker, public places pages, search |
| Document upload pipeline (2.2.2, 2.2.5) | Reuse | Clearance + ID |
| Application screen and documents through our server (2.3.1) | Reuse | Helpdesk worker page |
| Activate (2.3.2) | Rework | Verify (no DILG date; profile goes public) |
| Return with reasons (2.3.3, `feat/2.3.3-return`) | Reuse | Helpdesk Return |
| Send for checking, My application (2.2.3) | Reuse | WorkerStatus |
| Email (`EmailSender`, Resend, templates, outbox fake) | Reuse | New templates |
| Admin barangay list, filters, pager (1.6, 2.3.0) | Rework | Helpdesk queue and worker lists |
| Captain invites, join code, ticket, claim (2.1–2.2) | Archive | — |
| DILG confirmation, captain role, barangay activation, approvers, mayor plans | Archive | — |
| CI, security scans, e2e helpers, CSP, theme, i18n | Reuse | Same |

**Archive:** tag `archive/barangay-v1` on `main` before the cleanup (pushed with the user's go-ahead), plus the kept branch `feat/2.3.3-return`. "No dead code" is applied literally, with one exception the user approved (2026-12-31): `src/server/files/file-type.ts`, `src/components/auth/upload-file.ts` and `src/server/email/notify-admins.ts` stay, with their unit tests, because P.3 uses them again a week later; nothing reaches them from a page and they hold no grants. Any other generic helper that loses its last caller is deleted, and a later slice restores it from the tag (`git checkout archive/barangay-v1 -- <path>`).

## 11. Canvas: 121 → 108 artboards

**Before:** read in full on 2026-12-31 (live version `1798344053-a425`, identical to `canvas-hashes.txt`): **121 artboards, not 89**: 64 desktop files (57 screens, the shared parts `Header`, `AdminBar`, `Join`, `Assistant`, `PublicBar`, `PublicFooter`, and the `Mobile` overview) and 57 `m-*` phone frames. SKILLSPINAS_NOTES.md said 89; rewritten in this PR. Every `m-X` frame only imports `X` and adds a label strip, so changing `X` changes its phone version; a renamed `X` renames `m-X`.

**After (published with the user's go-ahead, version `1798737668-85fa`):** **108 artboards: 58 desktop, 50 `m-*`**, the changes in the table below. Checked again in session 42: the live version had moved to `1798738455-894f`, with every project file's hash unchanged (the Design tool updating its own files, not a design change), and seven key screens rendered from the live files.

**Rows (as published):** 0 · Theme sample; 1 · Start; 2 · Everyone (public pages); 3 · User; 4 · Skilled worker; 5 · Helpdesk; Later (after the soft launch: posts, job board, offers, phone overview); 6 · Admin; Shared parts; then the mobile rows in the same order (Mobile views, Mobile · 1 … 6, Mobile · Later). The captain and mayor rows and their mobile rows are gone. The older row "Added 16 Dec" still holds Tour, About, Privacy, Terms, AdminPages, MayorPageEdit, PublicBar and PublicFooter; moving them into rows 2, 6 and Shared is a follow-up (titles and layout only).

**Decisions for the canvas (Claude, for the user's approval with this plan):**
- No barangay activation: every barangay is open to workers.
- Helpdesk members use the admin login ("SkillsPinas staff").
- Job screens are **parked** in the "Later" row, not deleted: bookings come back after the launch.
- Workers' replies to reviews are not in the soft launch: removed from Profile.
- The Assistant is hidden on soft-launch screens (User AI later).

| Artboard (and `m-` frame) | Action | What changes |
|---|---|---|
| ThemeDusk, Logo | Keep | ThemeDusk's tagline "Cleared by your barangay" → "Verified by SkillsPinas" (Logo has no tagline) |
| Auth (+ SignUp, Verify, TwoFactor wrappers) | Update | Persona cards User / Worker; no captain or mayor invite links, no invite code; "Staff sign-in"; sign-up "I am a…" user or worker |
| Recover | Update | No "verify at your barangay hall / captain confirms"; the helpdesk checks the ID |
| Mobile (overview) | Park | Jobs feed, post with radius, chat with offer |
| Main, m-Devices | Update | Hero "verified by SkillsPinas (barangay clearance + valid ID)"; nav without posts, jobs, captain, admin; top match without "signed by Kap."; two kinds of people; footer without "For barangays" |
| Skills | Update | Nav; "the helpdesk reviews it"; no captain name; "verified" |
| Places, Province, City | Update | No "not yet on SkillsPinas", no Live / Setting up / Not activated block, no coordinator helping captains; "Find workers here"; the mayor card stays as content |
| MayorPage | Update | Content only: no message or edit links for the mayor's office, "Updated by SkillsPinas", no "barangays live" |
| Barangay | Update | Captain card as content (no "approves workers", no "Message the captain"); verified wording; "Projects posted by SkillsPinas"; reviews count instead of jobs done |
| Profile | Update | "Verified by SkillsPinas on …; clearance from Brgy. X" (no clearance number); "Message" is the only contact; no booking stats, no reply; "Leave a review" moves to ReviewForm |
| JoinResident | Rename → **JoinUser** | Join's user branch texts |
| GetHelp | Update | Find workers: skill, distance from the barangay centre point, sort by distance or rating, minimum stars; "Message"; no "Or post it", no "Use my location"; AI photo tab drawn as "Later". The drawn **map is not in the soft launch** (a list only; tile provider undecided): to be marked "Later" on the canvas (follow-up) |
| PostIssue, MyPosts, JobsNear, JobDetail | Park | Out of the soft launch |
| Messages | Update | No job-request panel (budget, booking, mark done); side panel: worker card, View profile, Leave a review (after a reply), Block, Report; "the helpdesk reviews reports" |
| Notifications | Update | Messages, application verified / returned / rejected, suspended, new review; no jobs, offers, SMS |
| ResidentProfile | Rename → **UserProfile** | Name, home barangay, 2-step, reviews written; no issues, jobs, radius, "what workers say" |
| Settings | Update | Barangay instead of location and radius; no "Turn off two-step"; worker mobile "Only the admin sees this" (not drawn yet: follow-up) |
| Assistant | Update (later) | No "Post it for me"; verified wording; hidden at launch |
| JoinWorker | Update | Any barangay; "the SkillsPinas helpdesk checks your documents" |
| Register | Update | Helpdesk wording; valid ID step with the ID-type select; clearance issue date; attestation; "Send to SkillsPinas for checking"; SAMPLE-documents notice; mobile "only the admin sees it" |
| Application | Rename → **WorkerStatus** | States from CaptainStatus: unfinished, waiting, returned (reasons, documents to send again), rejected, verified, suspended; "Returned by the SkillsPinas helpdesk" |
| WorkerHome | Update | Status chip, availability, rating and reviews, clearance date, recent messages; no jobs, offers, schedule |
| JoinCaptain, CaptainStatus, CaptainJobs, CaptainProfile, JoinMayor, MayorDesk, JoinCityEditor, AdminBarangays | **Delete** | (CaptainStatus' states copied into WorkerStatus first; AdminBarangays' document rows into HelpdeskWorker) |
| CaptainRoster | **Delete** after folding in | Suspend-with-reason dialog and roster table → HelpdeskWorker and Helpdesk's Verified tab |
| Captain | Rename → **HelpdeskWorker** | The worker's page: clearance (issued within 6 months, phone or QR check), valid ID with type, 5-minute document links, Verify / Return with reasons (documents to send again, staff note) / Reject, history, suspend and unsuspend |
| BarangaySetup | Rename → **AdminBarangayPageEdit** | The admin edits a barangay's public content; no activation, no worker requirements; AdminBar |
| AdminLogin, AdminFirstLogin, AdminRecover | Keep | "SkillsPinas staff · log in"; first sign-in reused for helpdesk invites |
| Admin | Update | KPIs: verified workers, waiting, messages, hidden reviews; helpdesk queue summary; AdminBar |
| AdminHome | Update | Tiles: Workers, Helpdesk team, Reviews, Reports (AI later) |
| AdminBarangayList | Update | No captain line; centre point column; "Edit page" |
| AdminInvites | Rename → **AdminHelpdeskTeam** | Invite by email, invites with Resend / Revoke, active members with disable / enable / remove and a reason, permission summary |
| Reports | Rename → **AdminReports** | Audit log (who, role, action, record, reason code, time, via; never contents), filters, counts from events; "Ask AI for a custom report" and Export Excel / PDF / Word drawn as "Later" |
| Moderation | Rename → **HelpdeskReviews** | Reviews only: queue (newest, reported, awaiting check), detail, Hide / Restore with a reason code; no remove, warn or suspend |
| AdminProfile | Update | Roles matrix User / Worker / Helpdesk / Admin with the confirmed limits; activity → AdminReports |
| AdminOfficials | Rename → **AdminPages** | The admin edits officials as page content; no invites, elections or access |
| MayorPageEdit | Update | Admin only; AdminBar |
| Helpdesk | Update → **Helpdesk home + queue** | Counts (to verify, returned waiting, verified today), tabs Waiting / Returned / Verified / Suspended, search by name or barangay, the confirmed limits box; HelpdeskBar |
| Header | Update | Find workers, Messages, Worker home, Places |
| AdminBar | Update | Barangays, Workers, Helpdesk team, Reviews, Reports, People & roles (AI later); "View as" user, worker, helpdesk |
| Join | Update | No captain or mayor branches; user and worker texts; admin and staff branches kept |
| PublicBar | Keep | — |
| PublicFooter | Update | No "For barangays" |
| Tour | Update | Lanes Admin, Helpdesk, Worker, User, Visitor |
| About, Privacy, Terms | Update | Verified by SkillsPinas; in-app messages only; documents seen by helpdesk and admin, mobile by admin only; audit log, reviews, AI; the helpdesk may hide reviews |
| Main, Skills, Profile, GetHelp, Register, Messages | (also) | Each draws its own copy of the old nav: edited by hand |

**New artboards** (AdminAI and ReviewForm with their `m-` frames; the shared HelpdeskBar has none):

| New | Start from | Contents |
|---|---|---|
| **HelpdeskBar** (shared) | AdminBar | Queue, Workers, Reviews, Sign out |
| **AdminAI** | Assistant | Full-width chat under AdminBar, model picker, history, quick prompts, proposals with Confirm, "via AI" note (after the launch; drawn now) |
| **ReviewForm** | Profile's review block, MyPosts' rating | 1–5 stars, comment, "after this worker replied to you" gate, thank-you and "awaiting check" states, the hidden-with-reason state for the author |

Renamed-and-updated artboards above cover the rest of the list asked for: Helpdesk home and queue (`Helpdesk`), the worker's page (`HelpdeskWorker`), `HelpdeskReviews`, `AdminHelpdeskTeam`, `AdminReports`, `WorkerStatus`. The existing `Messages` fits once its job panel goes.

## 12. Stories and P.1 slices

Each story is sliced at its start (rule 6); the estimates below are for the timeline only. Every story's criteria include, besides its own: Vitest, pgTAP for its RLS, Playwright on desktop, 360 and 430 plus db-errors, both review agents, en/tl/ceb texts and `npm run translations:sheet`, docs in the same PR, audit-log rows tested for each staff action.

**P.1 Archive and clean up** (3 slices; detail below)
- [ ] `archive/barangay-v1` tag on `main` before the first deletion (pushed with the user's go-ahead).
- [ ] No captain, mayor, approver, invite, join-code, DILG or activation page, route, service, component, test, e2e spec, screenshot baseline, message text, grant, table or function remains; `grep -ri "captain\|mayor\|dilg" src supabase e2e messages` finds only public page content and this plan's history.
- [ ] Roles are `user`, `worker`, `helpdesk`, `admin`; `resident` rows became `user`.
- [ ] `audit_log` and `events` exist, append-only as in section 7, tested in pgTAP (no role can update, delete or truncate; the trigger records changed field names only).
- [ ] Admin login, recovery, `/sign-in`, places and the admin barangay list (without status) still work; CI and the nightly full matrix green; db-deploy succeeded.
- [ ] CLAUDE.md (roles, folders, roadmap table, stack), `docs/roadmap.md`, `docs/architecture.md`, `docs/checklists.md` rewritten for the new product.

**P.2 Helpdesk accounts** (2 slices)
- [ ] The admin invites a helpdesk member by email (AdminHelpdeskTeam); the invitee sets a 15+ character password, an authenticator app and backup codes (the captain join's account steps reused).
- [ ] The admin lists helpdesk members (name, email, last sign-in, status), disables and re-enables one with a reason, and removes one; each action logged.
- [ ] A helpdesk member signs in at the admin login and lands on Helpdesk home with the HelpdeskBar; admin pages refuse them.

**P.3 Worker sign-up and documents** (3 slices)
- [ ] Clerk allows public sign-up by email only (access mode no longer Invite-only, phone identifier off; the user changes it in the dashboard, recorded in `docs/setup/accounts.md`).
- [ ] A worker signs up with email, password and 2-step (backup codes), picks a non-test barangay (province → city → barangay, search), adds 1–10 skills and a mobile number (admin only).
- [ ] The worker uploads a barangay clearance (issue date within the last 6 months, checked) and a valid ID (type from the 7), JPG/PNG/PDF ≤ 10 MB, checked by bytes; ticks the attestation; sends.
- [ ] WorkerStatus shows unfinished, awaiting check, returned (reasons, documents to send again), rejected and verified; the shared helpdesk address gets "New worker to verify".

**P.4 Helpdesk verification** (3 slices)
- [ ] Helpdesk home shows counts (to verify, returned waiting, verified today) and the queue, oldest first, with search by name or barangay and filters.
- [ ] The worker page shows the application, documents (5-minute links, each opening logged), history; Verify (creates the public profile, emails the worker), Return with reasons and documents to send again plus a staff note (emails reasons, never the note), Reject with a reason code (emails; files deleted after 30 days).
- [ ] Suspend and unsuspend a verified worker with a reason code; a suspended worker disappears from search and can't receive new conversations.
- [ ] Retention jobs as in section 5, tested against the local stack.

**P.5 Centre points, public profiles, home and worker home** (3 slices)
- [ ] Every Surigao del Norte and test barangay has a centre point from the chosen source, loaded by migration; source and licence in `docs/data/places.md`; attribution shown where the licence asks.
- [ ] Profile, Skills, Places, Province, City and Barangay show verified active workers only: name, skills, barangay, rating and count, reviews; never a phone number; "Verified by the SkillsPinas helpdesk"; no `is_test` place in public queries.
- [ ] Main (home) in the new wording, with the skill search entry into GetHelp.
- [ ] WorkerHome: status chip, availability, rating and reviews, clearance date, recent messages; the worker edits display name, bio, skills (1–10) and availability, each change logged.

**P.6 User sign-up and search** (2 slices)
- [ ] A user signs up with email, password and 2-step and picks a home barangay.
- [ ] UserProfile and Settings: public name (first name and last initial), home barangay, 2-step status, reviews written; no address, no radius.
- [ ] GetHelp finds active verified workers by skill within a distance (5/10/15/25 km between centre points) or a city, sorted by distance or rating, minimum stars filter, paged; works signed out (Message asks to sign in); each search records an `events` row.

**P.7 Messages** (2 slices)
- [ ] A signed-in user starts a conversation from a worker's profile; both sides see their threads with unread marks; the open thread refreshes while visible; text only, 1–2000 characters, rate-limited (per user and per IP).
- [ ] The other side gets at most one email an hour per conversation, without the text.
- [ ] Block and report; a reported thread is visible to staff, each opening logged.

**P.8 Reviews and moderation** (2 slices)
- [ ] A user can review a worker only after the worker replied in their conversation; one review per pair; 1–5 stars and an optional comment ≤ 1000; editable and deletable by the author; the worker's rating updates.
- [ ] HelpdeskReviews lists reviews (newest, reported, awaiting check); the helpdesk hides or restores with a reason code; the author sees the reason and can edit, which sends it to awaiting check.

**P.9 Admin editing and Reports** (3 slices)
- [ ] The admin edits workers (profile, skills, barangay, status, mobile), users, applications (reopen), reviews (hide or restore with a reason, as the helpdesk; a review is deleted only by its author or with the author's account), helpdesk accounts and settings, each through a service with zod and a logged change; deletes an account with a confirmation.
- [ ] Reports: the audit log with filters (actor, role, action, table, dates, via) and paging; counts from `events` by period, place and skill.

**P.10 Soft-launch readiness** (1 slice)
- [ ] Test data seed (test places, SAMPLE documents, test workers and users), testers' accounts, a short notice for testers (closed test, sample documents only), production run-through on desktop and a phone, the demo script.
- [ ] About, Privacy and Terms as drafts with the closed-test notice (SAMPLE documents only; what is collected, who sees it, the audit log, retention as proposed), shown before a tester signs up; the lawyer's version replaces them before the public launch.

**Screens placed after the review** (the reviewer found screens with no story; the user approved Claude's placement, 2026-12-31): WorkerHome and Main into P.5 (now 3 slices), UserProfile and Settings into P.6, About/Privacy/Terms drafts into P.10. **After** the soft launch: the `Notifications` screen and the Header bell (at launch the notices are emails: message, verified, returned, rejected, suspended) and public-page content editing (`AdminBarangayPageEdit`, `AdminPages`, `MayorPageEdit`, officials and projects; at launch the places pages show the place and its verified workers only).

**After the soft launch** (stories written at their own kickoff): P.11 admin AI, reports and exports; P.12 user AI; P.13 subscriptions and payments; P.14 SMS and mobile sign-up; P.15 Android and iOS; P.16 (built first, [phase-jobs.md](phase-jobs.md)) job posts, quotes and bookings.

### P.1 slices (proposed)

| Slice | Branch | Contents | Order reason |
|---|---|---|---|
| **P.1.0** Remove the captain and mayor app | `chore/p.1.0-remove-captain-app` | Archive tag first (go-ahead). Delete `join/`, `captain/`, `admin/(console)/invites`, the application screen and Activate, their services (`src/server/join/`, `admin/invites.ts`, `activate.ts`, `applications.ts`), components (`components/captain/`, `JoinCaptain`, `JoinDocuments`, `InviteForm`, `SentInvites`, `ActivateForm`, `StatusChip`); in `src/server/auth/` `getApplicant`, `requireApplicant`, `getCaptain`, `requireApplicantOrCaptain`, `checkApplicantAccount`, `issueSignUpTicket`, `newAccountSession`; `src/lib/barangay-status.ts`, `dilg-date.ts`, `proof-files.ts`; `createAnonDb` if nothing else uses it; email templates (`captain-invite`, `captain-activated`, `admin-application`; `notify-admins.ts`, `file-type.ts` and `upload-file.ts` stay, section 10); the sign-in's captain branches; the proxy areas and the `join` and `captain` CSP areas in `next.config.ts`; `IP_HASH_KEY` (CI workflows, `scripts/ci/playwright-docker.sh`, `.env.example`, `docs/setup/accounts.md`, `docs/architecture.md`; Vercel with the user's go-ahead) unless kept for P.6/P.7; e2e specs (`join*`, `admin-invites`, `admin-application`, `admin-activate`, `captain-recover`, `db-errors/join-errors`), helpers only the captain flow uses (`invites.ts`, `join.ts`), screenshot baselines; unit tests; en/tl/ceb texts; the issue template's captain wording; the barangay list without status; CLAUDE.md folders and commands; `npm run translations:sheet`. Each file is checked with grep before it goes: removed only if nothing outside the captain flow uses it | The app stops calling the old functions **before** they are dropped, so production never calls a missing function |
| **P.1.1** Database cleanup and audit foundation | `chore/p.1.1-db-cleanup-audit` | Before: the proof-of-office test files deleted through the Storage API (go-ahead). Migration 1, in dependency order: storage policies, `user_roles` scope, then the old tables, functions, grants, enums and the empty bucket; recreate `app_role`. Migration 2: `audit_log`, `events`, the generic audit trigger, `app.is_helpdesk()`, `app.is_staff()`. pgTAP rewritten; types regenerated in Git Bash; `cleanup_daily`, `daily.sh`, `daily.test.sh` and `cleanup.yml` without proof-of-office and `forget_deleted_documents` | Runs only after P.1.0 is deployed; db-deploy checked after the merge |
| **P.1.2** Docs for the new product | `docs/p.1.2-new-product-docs` | CLAUDE.md (intro, roles, roadmap table, stack, architecture rules), `docs/roadmap.md`, `docs/architecture.md`, `docs/checklists.md`, `docs/data/places.md`, the archived lines in follow-ups and gotchas | Short; closes P.1 |

## 13. Timeline, risks and cut order

Pace measured 17–30 December: about 1.1 slices a working day. Days off: none until 19 January (user, 2026-12-31).

| Dates | Work |
|---|---|
| 31 Dec – 2 Jan | This plan, canvas update, plan PR; the user approves and merges |
| 2–5 Jan | P.1.0–P.1.2; **4 Jan:** domain and Resend for production (planned with the user) |
| 5–7 Jan | P.2 helpdesk accounts |
| 7–10 Jan | P.3 worker sign-up and documents |
| 10–13 Jan | P.4 helpdesk verification; **12 Jan: cut decision** |
| 13–15 Jan | P.5 centre points and public profiles; P.6 user search |
| 15–17 Jan | P.7 messages; P.8 reviews |
| 17–18 Jan | P.9 admin editing and Reports (if not cut); P.10 readiness |
| **19 Jan** | Soft launch (closed, test data, SAMPLE documents) |
| 29 Jan | The presentation (still on, user 2026-12-31): the soft-launch product plus what lands after the 19th |

Count: 3 + 2 + 3 + 3 + 3 + 2 + 2 + 2 + 3 + 1 = **24 slices** against about **18** slices of room (17 working days, 2–18 January, at about 1.1 a day). **Short by about 6.** The user chose the full scope (2026-12-31), and added WorkerHome, Main, UserProfile, Settings and the About/Privacy/Terms drafts after the review (+1 slice).

Updated 2 January 2027, after P.2.0: P.2 has 3 slices, so **21 are left** against about 17.6 of room from 3 to 18 January: short by 3 to 4. P.16 (job posts) comes after the soft launch, so it changes neither this count nor the order below; the slices cut here compete with it for 20–28 January ([phase-jobs.md](phase-jobs.md) section 10).

**Cut order** (decided on 12 January; each step saves about a slice):
1. Reports: the audit log list with filters only; counts and charts after the launch.
2. Admin editing: worker profile, status and helpdesk accounts only; the rest by migration or the dashboard's read-only view meanwhile.
3. Message reports: block only; reports after the launch.
4. Public City and Barangay pages: as today minus officials' sign-in wording; top workers there after the launch.
5. Suspend: admin only (one button, no helpdesk UI).
6. Otherwise: move the soft launch to about 24 January.

**Risks:**
- **Pace:** above; the 12 January check and the cut order.
- **Clerk production instance** (decided 2026-12-31): set up after the domain on 4 January, at the latest in P.10; a slip leaves testers on the development instance (banner, user caps).
- **Production uses the dev database** (Supabase): fine for a closed test with test data; a separate production project before the public launch.
- **Email on Preview/production** not working until the Resend steps are done (section 15, open question).
- **Centre-point data**: names that don't match PSGC need hand matching (337 barangays): about half a slice of checking.
- **Old tests deleted:** coverage drops in P.1 by design; P.2–P.9 rebuild it story by story.
- **Real personal data:** SAMPLE documents only until the lawyer (decided).

## 14. Security and Data Privacy Act notes

- **Real IDs:** none before the lawyer; testers upload SAMPLE documents. The upload screens say so during the soft launch.
- **Data collected** (minimum): name, email, password (at Clerk), 2-step factors (at Clerk), worker's mobile (admin only), home barangay (never an address), skills, clearance and ID files (deleted 30 days after the decision), messages, reviews, audit and event rows.
- **Never logged or emailed:** phone numbers, ID numbers, addresses, message or review text, document contents; Sentry (later) gets none of them; AI requests keep no prompt or answer text.
- **Audit log retention:** nothing deleted until the lawyer answers (proposed: 5 years for staff actions); `events` 13 months.
- **Messages retention** (proposed, open question for the lawyer): kept while the account exists, then 1 year; unsent messages purged with their thread.
- **Messages:** private to the two people; staff open a thread only after a report, and each opening is logged. The Privacy Notice must say so.
- **AI and photos:** photos go to the Claude API only for the answer, not stored by us; the Privacy Notice names Anthropic as a processor; no document, phone number, message text or ID number is ever sent to the AI.
- **Processors abroad:** Vercel, Supabase (Singapore), Clerk, Resend, later Anthropic, Stripe and a GCash provider: processing agreements to confirm with the lawyer (question 7, updated).
- **Rate limits:** sign-in and sign-up (Clerk), uploads (15 an hour, as today), search (per IP), messages (per user, per IP), reviews (per user), AI (per user, global cap).
- **OWASP checks per slice:** access control by RLS and pgTAP per role; injection: RPC with typed parameters only; security misconfiguration: CSP per area; vulnerable components: `npm audit` blocks high/critical; SSRF: none (no user URLs fetched); logging: the audit log.
- **Lawyer questions, rewritten for the new product** (in `docs/open-questions.md`): NPC registration with workers' IDs and clearances; DPO; Privacy Notice and Terms (messages, reviews, AI, photos); retention of IDs, clearances, the audit log and messages; processing agreements; testers' consent wording; whether showing a worker's rating and barangay publicly needs consent beyond the Terms.

## 15. Gaps check (docs/follow-ups.md, docs/open-questions.md, docs/gotchas.md, 2026-12-31)

Every item was marked **valid** (stays as it is), **carried** (into a story of this plan; its line in follow-ups now names the story) or **archived** (belongs to the old flow; removed from the list, kept in git and the `archive/barangay-v1` tag). The files themselves are changed in this PR.

**docs/follow-ups.md**

| Item | Mark |
|---|---|
| Places service without a real data source (Phase 1 gap) | Carried: P.5 (public places pages use it with a Supabase source, or remove it) |
| Picker over 1000 barangays per province | Carried: P.3 (the worker's barangay picker; before a second province) |
| `admin_list_barangays` status cost (six EXISTS per row) | Archived: the status goes in P.1 |
| No real email on previews and production until the domain is verified | Valid (4 January) |
| Canvas: `Join.src.html` / `Auth.src.html` older than the canvas | Valid (Auth); Join archived |
| Canvas: old wording on Captain, AdminOfficials, AdminBarangayList; prototype link on CaptainStatus; AdminBarangays' Captain column at 360 | Archived (screens deleted or redrawn in this PR) |
| Canvas: dead buttons kept on purpose | Carried: this PR's canvas update ("Use my location" goes: centre points only; booking buttons go: no bookings at launch) |
| Canvas: Recover radio cards; Recover screens vs canvas; restart line wording | Valid (canvas pass, app texts) |
| Canvas: Recover non-admin variant | Carried: P.3/P.6 (users and workers use it); the captain variant archived |
| JoinCaptain "Check your authenticator app" screen; step list marks "Backup codes" current | Carried: P.2 (the helpdesk invite reuses the account steps) and JoinWorker |
| Sign-in screens vs canvas (sky header, hero title at 768, Back pill, wording) | Valid |
| My application vs CaptainStatus (fonts, widths, dates) | Carried: P.3 (WorkerStatus) |
| Documents step: focus ring after a click, tablet width, "Need help?" line | Carried: P.3 |
| 2.2.7 additions: Test chip size and its own colour | Carried: P.4 (helpdesk queue); invite Province select archived |
| Select fonts differ between admin screens | Carried: P.4 |
| 2.3.0 additions: Status column and chips | Archived; search label carried to P.4 |
| Sent invites at 720–900 px; "Not sent" shows "Invited" | Archived |
| AdminHome still the Phase 1 console | Carried: this PR (Admin home redrawn) and P.9 |
| 2-step reset runbook's dashboard step untried | Valid (now covers admin and helpdesk) |
| Session tokens carry the email: do Supabase logs keep JWT claims? | Carried: P.10 and the lawyer's checks |
| Flaky `admin-barangays.spec.ts:61`, `admin-sign-in.spec.ts:150`, 2.3.0's local timeouts | Valid (specs stay) |
| Supabase CLI 3.8.0 | Valid |
| Hyphen line breaks, tl/ceb month names, Bisaya title | Valid (translation review; the title moves with the reused password step) |
| Vercel's 4.5 MB response cap vs 10 MB files | Carried: P.3/P.4 |
| Application screen on its own page; Back keeps the filters | Carried: P.4 |
| "Open" in a tab, PDFs on phones | Carried: P.4 |
| The list row's `::after` link covers actions | Valid (barangay list) and carried to P.4 |
| Help line names Activate only | Archived |
| Proof-of-office retention (return 30 days, role ending 60 days) | Replaced by section 5's retention rules: carried to P.4 |
| Activated state buttons, captain term start | Archived |
| Activate's answer lost after commit: no email | Carried: P.4 (Verify's email resend, one idempotency key) |
| Row focus ring on the barangay list | Carried: P.4 |
| Hosted daily cleanup never deleted a file yet; HEIC photo test | Carried: P.3 (first preview upload; HEIC owner the user) |
| Canvas Upload button 40 px | Carried: this PR (JoinWorker) |
| My application returned and rejected states | Carried: P.3 |
| Footer "We email you at…", "Contact SkillsPinas" with no address | Valid (support address after 4 January) |
| `/sign-in` follows the Auth canvas only in part | Carried: P.3/P.6 (sign-up for users and workers) |
| Losing the authenticator before sending the application | Carried: P.9 (admin: delete an unverified account so the person starts again) |
| Join page sends returned/rejected applicants to "Sent" | Archived |
| Barangay centre points | Carried: P.5 |
| Test data; `is_test` rule in public queries | Carried: P.10; P.5/P.6 |
| Search by city or municipality | Carried: P.6 (criterion written) |
| `SmsSender` | Carried: P.14 (after the soft launch) |

**docs/open-questions.md**

| Question | Mark |
|---|---|
| TypeScript 6.1+/7 | Valid |
| Repo private | Valid; moved from "before the pilot" to "before the public launch" |
| Clerk's SMS price; SMS-fraud protection; SMS in 5a | Carried: P.14 (the soft launch is email only, proposed) |
| Map tile provider | Valid, after the soft launch (GetHelp is a list at launch) |
| Lawyer (NPC, DPO, notice, retention, processors) | Rewritten for workers' IDs, clearances, messages, reviews, AI and photos (section 14) |
| "Usually within 2 working days" | Rewritten for the helpdesk's promise to workers |
| Resend test sender on Preview | Valid (waiting for the user) |
| Next cut if we slip | Closed: replaced by section 13's cut decision on 12 January |
| Mayor's proof of office; representative approvers | Closed: obsolete |
| Admin first password | Valid (only `admin:create` sets one; helpdesk members set their own) |
| Clerk's 15-character minimum for everyone | Carried: P.3, now urgent (users and workers get it) |
| New: is the 29 January presentation still on? Days off after 1 January? Email-only sign-up at launch? Clerk production instance before the 19th? | Added |

**docs/gotchas.md:** all valid (git, Vercel, database, Next.js and Clerk, tests, canvas), except three lines that name old parts: `captain_invites.created_by` (archived with the table in P.1.1), the sign-in CSP areas list (`admin`, `join`: updated in P.1.0) and the invite-specific e2e notes (outbox, random barangays: generalised in P.1.0). The traps themselves stay.

## 16. The user's answers and additions (record, 2026-12-31)

Kept as given; where the plan above differs, the later decision in `changes/docs-pivot-kickoff.md` wins.

### Answers to the draft's open decisions
1. Same repo, with an archive tag (`archive/barangay-v1`) before the cleanup.
2. Soft launch on 19 January: closed, test data and a few consenting testers; public launch after the lawyer.
3. Valid IDs: PhilSys, driver's licence, passport, UMID, postal ID, voter's ID, PRC. A clearance must be issued within the last 6 months, and the helpdesk confirms it by phoning the barangay hall or scanning the clearance's QR code where it has one.
4. Barangay centre points only.
5. 2-step for every user too, users included (as today). Accepted friction; revisit after the soft launch if sign-ups drop.
6. Workers' phone numbers: **superseded the same day** (see the additions below): admin only.
7. Not answered yet. Default until the user says otherwise: the helpdesk verifies, returns with reasons, rejects, and suspends with a reason; only the admin deletes accounts.

### Additions (second message), with Claude's notes

**A. Workers' phone numbers are shown to no one but the admin.**
- The helpdesk and users don't see them either.
- Consequence: users must reach workers **inside the app**. Proposed: in-app messages, and later bookings, move into the soft-launch scope; an optional "request a call" the worker accepts comes later.
- Masked calling (a relay number) is possible later but costs money per call.

**B. The admin can amend anything in the admin pages**: worker profiles, applications, reviews, helpdesk accounts, settings.
- Every change is logged (C).
- Changing a user's own words or a document is a different kind of change. Proposed: hide or restore with a reason rather than rewrite; see E.

**C. Everything is logged, for a Reports page.**
- An append-only `audit_log` table: who, what action, on which record, when, from which role, and the before and after values of the fields that changed.
- Written by the database functions themselves, so no path skips it. No one can update or delete it, not even the admin.
- Under the Data Privacy Act the log stores record ids and field names, not ID numbers, phone numbers or document contents. Retention to be decided with the lawyer.
- Product events for reports (searches, contacts, sign-ups) go to a separate events table.

**D. An AI for admins** that does most admin work, builds custom reports on request, and exports them as Excel, PDF and Word, with a model picker.
- Claude's notes:
  - The AI works through fixed, tested tools (read-only report queries over the audit and events tables, plus specific admin actions), never raw SQL.
  - Any change it proposes is shown and confirmed by the admin, then logged as "admin via AI".
  - Text written by users (reviews, comments, messages) reaches the AI as data, not instructions, to guard against prompt injection.
  - The model picker offers the current Claude models (e.g. Opus for complex reports, Haiku for quick answers), with a sensible default.
  - Exports are built on the server from the report's rows, with a library per format (to choose with Context7 and `npm view`).

**E. Reviews and comments.**
- Users rate a worker 1 to 5 stars and comment, only after they actually contacted or hired that worker, so reviews can't be invented.
- Search can sort by rating, e.g. "5-star workers near me".
- The helpdesk (and admin) can moderate a review or comment. Proposed: hide or restore with a reason, and fix spelling or remove personal data with the original kept in the audit log, rather than freely rewriting what a user said. That keeps the ratings trustworthy and is fairer to users.

**F. An AI for users**: answers questions, looks at a photo of the problem, recommends the kind of work and skill needed, and suggests the nearest well-rated verified workers.
- Photos go only to the AI call and are not stored unless the user attaches them to a request.
- AI calls are rate-limited per user.

**G. Platforms.** Web app first, responsive and installable. Android and iOS later. The existing rule (logic in `src/server/`, `/api/v1` routes over the same services) keeps that move cheap.

**Scope for the soft launch on 19 January (proposed, the user decides):**
- In: worker sign-up and documents; helpdesk verification; user sign-up and nearest-worker search; in-app messages (needed now that phones are hidden); reviews and comments with moderation; the audit log (from the first migration, since it can't be added afterwards for past actions); admin pages with editing.
- After: the admin AI with custom reports and exports, the user AI with photo checks, subscriptions and payments, mobile apps.
- Reason: about 19 days at one slice a day. The audit log and messages are foundations; the AI features sit on top of them and are safer to add once the data and logs exist.
