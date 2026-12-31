# The pivot: direct hire, verified by the helpdesk (kickoff draft, 2026-12-31)

**Status: draft, waiting for the user's approval.** Nothing gets deleted, archived or rebuilt before the approval (CLAUDE.md rule 7a). Written at the end of session 40 from the user's brief of 2026-12-31; the next session finishes it with the user (open decisions in section 9).

## 1. What changes, in one paragraph

SkillsPinas no longer runs through barangay captains or mayors. A **skilled worker** signs up, picks the barangay they live in, and uploads a **barangay clearance** and a **valid government ID**. The **helpdesk** checks that the documents are real and verifies the worker, or returns the application with reasons, or rejects it. A **user** (formerly "resident") signs in, describes the repair or maintenance they need, and finds the **nearest active verified workers** with that skill, then contacts or hires them directly. **Admins** run the platform and manage helpdesk accounts. An **AI helper** serves users (finding the right skill and worker) and admins (moderation, summaries). Paid **subscriptions for users** come at a later stage (Stripe, GCash and other Philippine payment methods). City, mayor and barangay information stays only as **public pages** (content, no accounts).

## 2. Roles

| Role | Signs in with | Can do | Sees |
|---|---|---|---|
| Visitor | — | Browse public pages, skills, places, worker profiles | Public data only (no phone numbers, no documents) |
| User | Email or mobile + 2-step | Search nearest workers, contact, (later) book, review, subscribe | Own requests, own messages, workers' public profiles |
| Worker | Email or mobile + 2-step | Register skills, upload clearance + ID, fix a returned application, set availability and work area | Own application and documents, own profile, requests sent to them |
| Helpdesk | Email + authenticator app only | Verify, return or reject worker applications; open the documents; suspend a worker with a reason | The verification queue, documents (5-minute links), worker accounts; never payment data |
| Admin | Email + authenticator app only | Everything the helpdesk does, plus: invite and remove helpdesk accounts, reports, moderation, settings | Everything; every action logged |

Removed roles: captain, mayor, representative approver, mayor's office editor (`city_editor`). Their tables and functions go into the archive (section 5).

## 3. Architecture (what stays, what changes)

Unchanged rules from CLAUDE.md: business logic in `src/server/`, thin Server Actions and `/api/v1` routes, RLS on every table, Clerk only inside `src/server/auth/` (still swappable), zod at every boundary, en/tl/ceb texts, the Dusk theme, Vercel + Supabase (Singapore), Resend behind `EmailSender`.

```mermaid
flowchart LR
  subgraph Browser
    V[Visitor / User] --> P[Public pages + search]
    W[Worker] --> J[Join + documents]
    H[Helpdesk / Admin] --> Q[Verification queue]
  end
  P --> N[Next.js on Vercel]
  J --> N
  Q --> N
  N --> S[src/server services]
  S --> DB[(Supabase Postgres + PostGIS, RLS)]
  J -- signed upload --> ST[(Supabase Storage, private bucket)]
  Q -- 5-minute link via our server --> ST
  S --> C[Clerk: sign-in, 2-step]
  S --> R[Resend: email]
  S --> AI[Claude API: AI helper, later]
  S --> PAY[Stripe / GCash: subscriptions, later]
```

Data model, new or changed (forward migrations on the same Supabase project; decided 2026-12-31):

- `worker_applications` (replaces `captain_applications`): worker, home barangay, status `unfinished → awaiting_check → verified | returned | rejected`, attestation, decided by and at.
- `application_documents`: kinds become `barangay_clearance`, `valid_id` (plus the ID type: PhilSys, driver's licence, passport, UMID, postal ID, voter's ID, PRC; list to confirm). The upload pipeline, first-bytes check, daily cleanup and the 23/24-hour rules stay.
- `application_returns`: reused as built in slice 2.3.3 (reasons, documents to send again, note, history).
- `workers`: public profile (display name, skills, barangay, availability, service radius), `status` active / suspended, `verified_at`, clearance expiry (a barangay clearance is usually valid 6 months: re-check rule to decide).
- `skills` and `worker_skills`: the skills directory.
- Location: each barangay's **centre point** (PostGIS `geography(Point)`; source and licence in `docs/data/places.md`, still open). Search ranks workers by distance from the user's barangay or shared location; a worker's own address is never stored or shown.
- `user_roles`: roles `user`, `worker`, `helpdesk`, `admin`.
- Archived (dropped by migration after the archive tag): `captain_invites`, join-code tries and tickets, captain and mayor role rows, DILG and decision columns tied to barangay activation, `admin_*_captain_*` and `admin_activate_barangay` functions.

## 4. Hand-offs between roles

```mermaid
sequenceDiagram
  actor W as Worker
  participant App as SkillsPinas
  actor HD as Helpdesk
  actor U as User
  W->>App: Sign up (email or mobile, 2-step)
  W->>App: Pick barangay, add skills
  W->>App: Upload barangay clearance + valid ID, attest, send
  App->>HD: Email + queue: "New worker to verify"
  HD->>App: Open documents (5-minute links)
  alt Documents fine
    HD->>App: Verify
    App->>W: Email: "You're verified"; profile goes public
  else Something to fix
    HD->>App: Return with reasons + documents to send again (+ note)
    App->>W: Email (reasons, never the note); My application shows what to fix
    W->>App: Upload named documents again, send again
  else Fake or ineligible
    HD->>App: Reject with a reason
    App->>W: Email; files deleted after the retention period
  end
  U->>App: Describe the job (or ask the AI helper)
  App->>U: Nearest active verified workers with that skill
  U->>W: Contact (phone or in-app message)
```

## 5. Reuse and archive

| Built part | Decision | Becomes |
|---|---|---|
| Sign-in (Clerk), 2-step, backup codes, recovery, admin login | Reuse | Same, for all roles; helpdesk signs in like admin |
| Roles + RLS framework, `requireRole()` | Reuse | New role names |
| Places (PSGC provinces, cities, barangays, test places) | Reuse | The worker's barangay picker; public places pages |
| Document upload pipeline (2.2.2) | Reuse | Clearance + ID instead of proof of office |
| Application screen + documents through our server (2.3.1) | Reuse | Helpdesk's worker application screen |
| Activate (2.3.2) | Rework | Verify (no DILG date; the worker profile goes public) |
| Return with reasons (2.3.3, PR #74 branch) | Reuse | Helpdesk Return (reasons to rewrite for clearance/ID) |
| Send for checking, My application (2.2.3) | Reuse | The worker's My application |
| Email (`EmailSender`, Resend, templates, outbox fake) | Reuse | New templates |
| Admin barangay list, status filter, search (2.3.0) | Rework | Helpdesk queue and worker list (same search, filters, pager) |
| Captain invites, join code, ticket, claim (2.1–2.2) | Archive | — |
| DILG confirmation, captain role grant, barangay activation | Archive | — |
| Mayor page, mayor desk, approvers, city editor (plans) | Archive | Public city page stays as content |
| CI, security scans, e2e helpers, CSP, theme, i18n | Reuse | Same |

The archive is git: a tag (e.g. `archive/barangay-v1`) on `main` before the cleanup, plus the kept branch `feat/2.3.3-return`. Nothing is lost.

## 6. Designs: what to delete, update and add on the canvas

The canvas has 89 artboards (`SKILLSPINAS_NOTES.md`). The next session lists them all from `project/canvas.json` and fills in this table; the known ones:

| Artboard(s) | Action | Note |
|---|---|---|
| `CaptainStatus`, `m-CaptainStatus` | Update → `WorkerStatus` | Unfinished, awaiting check, returned (what to fix, named documents), rejected, verified |
| `Join` (captain), invite-code steps | Delete | Captain join |
| `JoinWorker` | Update | Barangay picker, skills, clearance + ID (ID type), attestation |
| `Application` | Update | The worker's returned state (from 2.3.3's CaptainStatus returned) |
| `Captain`, `CaptainRoster`, captain setup screens | Delete | Roster moves to the helpdesk |
| `MayorDesk`, mayor join | Delete | — |
| `MayorPage`, `City`, `Barangay` | Update | Public content only; drop "officials sign in", keep top workers and skills |
| `AdminBarangays`, `AdminBarangayList`, `m-` versions | Update → `HelpdeskQueue`, `HelpdeskWorker` | Queue of workers to verify; the decide box: Verify / Return with reasons (with the documents picker) / Reject |
| `AdminBar` | Update | Admin nav: Workers, Helpdesk team, Reports, Settings |
| **`Helpdesk` (missing)** | **Add** | Helpdesk home: counts (to verify, returned waiting, verified today), the queue, search by name or barangay, a worker's page (documents, history, suspend with reason) |
| **`HelpdeskBar` (missing)** | **Add** | The helpdesk's own bar (Queue, Workers, Sign out) |
| **`AdminHelpdeskTeam` (missing)** | **Add** | Admin invites, lists and removes helpdesk accounts |
| `JoinResident`, `GetHelp`, `PostIssue`, `MyPosts`, `Messages`, `Notifications` | Update | "Resident" → "User"; GetHelp is the MVP search (nearest verified workers) |
| `Main`, `Skills`, `Places`, `Province`, `Profile`, `About`, `Tour` | Update | Wording: verified by SkillsPinas helpdesk, not by the captain |
| `Assistant` | Keep | AI helper (after the MVP) |
| **Subscription screens (missing)** | Add later | Plans, pay with GCash / card, my subscription (after the MVP) |

Every updated or added artboard keeps the Dusk theme and gets its `m-` phone frame.

## 7. Stories (draft, for the user to approve; each sliced at its start)

1. **P.1 Archive and clean up**: archive tag; migrations drop captain/mayor tables and functions; delete their pages, services, tests and texts; CLAUDE.md, roadmap, notes and checklists rewritten; all checks green.
2. **P.2 Roles and helpdesk accounts**: roles `user`, `worker`, `helpdesk`, `admin`; the admin invites a helpdesk account (authenticator only); the helpdesk bar and home.
3. **P.3 Worker sign-up and documents**: sign up, pick barangay, skills, clearance + ID type + ID, attestation, send; My application (from 2.2.3/2.3.3).
4. **P.4 Helpdesk verification**: queue, worker application screen, documents, Verify / Return with reasons / Reject, emails, worker states; suspend.
5. **P.5 Public worker profiles and skills**: verified workers on Skills, Places and Profile pages.
6. **P.6 User sign-up and nearest-worker search**: sign up, describe the job, nearest active verified workers by skill and distance (barangay centre points), contact.
7. **After go-live**: AI helper, messages and bookings, reviews, subscriptions (Stripe, GCash, PH payment methods), reports.

## 8. Timeline (the user asked for go-live on 19 January 2027)

At the measured pace (about one slice a day) P.1–P.6 is roughly 15–18 slices: tight but possible for a **closed launch with test data and a few consenting testers** on 19 January. A **public launch with real IDs** also needs:
- a Clerk production instance and a production Supabase project (production uses the dev database today);
- the domain and Resend (planned 4 January);
- the Data Privacy Act answers (NPC registration, a data protection officer, processor agreements): the lawyer is currently planned **after January**.

Recommended: closed launch on 19 January, public launch after the lawyer. The user decides (section 9).

## 9. Open decisions (next session, with the user)

1. Same repo with an archive tag (recommended; as safe as a new repo, no secrets in history; making the repo private is the real lever) or a new repo.
2. 19 January: closed launch with test data, or public launch (then the lawyer moves into January).
3. Which IDs count as valid, and how the helpdesk checks a clearance is real (phone the barangay? a QR on newer clearances? the issue date within 6 months?).
4. Location: barangay centre points only (recommended, private), or optional exact location for users.
5. Does a user need 2-step at sign-up (current rule: every user)? It adds friction for people who only search.
6. Do visitors see verified workers' phone numbers, or only signed-in users?
7. The helpdesk's limits: can it suspend or delete workers, or only verify/return/reject?

### Answers (user, 2026-12-31)
1. Same repo, with an archive tag (`archive/barangay-v1`) before the cleanup.
2. Soft launch on 19 January: closed, test data and a few consenting testers; public launch after the lawyer.
3. Valid IDs: PhilSys, driver's licence, passport, UMID, postal ID, voter's ID, PRC. A clearance must be issued within the last 6 months, and the helpdesk confirms it by phoning the barangay hall or scanning the clearance's QR code where it has one.
4. Barangay centre points only.
5. 2-step for every user too, users included (as today). Accepted friction; revisit after the soft launch if sign-ups drop.
6. Workers' phone numbers: **superseded the same day** (see the additions below): admin only.
7. Not answered yet. Default until the user says otherwise: the helpdesk verifies, returns with reasons, rejects, and suspends with a reason; only the admin deletes accounts.

### Additions (user, 2026-12-31, second message), with Claude's notes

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
