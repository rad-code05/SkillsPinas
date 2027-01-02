# SkillsPinas: project notes

SkillsPinas helps people in the Philippines find skilled workers near them and hire them directly. A worker signs up, picks the barangay they live in and uploads a **barangay clearance** (issued within the last 6 months) and a **valid ID**. The **SkillsPinas helpdesk** checks the documents and verifies the worker. Users find the nearest active verified workers, message them in the app and review them afterwards. City, mayor and barangay information stays as public pages only.

This is the product after the pivot of 31 December 2026: no captain, mayor or approver accounts. The plan is in [docs/phases/phase-pivot.md](docs/phases/phase-pivot.md); the old barangay-captain product is kept in the `archive/barangay-v1` tag and the branch `feat/2.3.3-return`.

## Where the design lives

- Design canvas: **SkillsPinas prototype**, https://claude.ai/artifact/3PjVBhkeM4azvC14mV38gW
- Artifact slug: `135ed2ba-0420-4d67-89bf-d5e8177b3a3f`. Last known version and file hashes: [design/canvas-tools/canvas-hashes.txt](design/canvas-tools/canvas-hashes.txt).
- **110 artboards: 59 desktop (1440 px wide) and 51 phone frames (`m-*`, 360–440 px).** The desktop files include the shared parts and the `Mobile` phone overview.
- Each screen is a file `project/<Name>.dc.html`; its phone frame is `project/m-<Name>.dc.html`. A phone frame only imports its desktop screen and adds a label strip, so you change the screen, never the frame.
- The layout, rows and screen titles are in `project/canvas.json`.
- How to read, preview and publish the canvas: [docs/design-canvas.md](docs/design-canvas.md).

To pick up in a new Claude Code session: "read the SkillsPinas canvas" (Claude uses the artifacts tools: `list_files`, then `read_file` on `project/canvas.json` and the screens).

## Theme

The "Dusk" theme (approved 2026-12-08) covers every artboard. Reference artboards: `ThemeDusk`, `m-ThemeDusk` and `Logo` in row 0. Theme rules: CLAUDE.md, "Design: Dusk theme".

## Canvas rows

| Row | Artboards |
|---|---|
| 0 · Theme sample | `ThemeDusk`, `m-ThemeDusk`, `Logo` |
| 1 · Start | `Auth` (log in), `SignUp` (user or worker), `Verify` (enter a code), `TwoFactor` (set up 2-step and backup codes), `Recover` |
| 2 · Everyone: public pages | `Main`, `Skills`, `Places`, `Province`, `City`, `MayorPage`, `Barangay`, `Profile` |
| 3 · User | `JoinUser`, `GetHelp`, `Messages`, `Notifications`, `UserProfile`, `Settings`, `Assistant` (later), `ReviewForm` |
| 4 · Skilled worker | `JoinWorker`, `Register`, `WorkerStatus`, `WorkerHome` |
| 5 · Helpdesk | `Helpdesk`, `HelpdeskWorker`, `HelpdeskReviews`, `JoinHelpdesk` (join from an invite) |
| Later (after the soft launch) | `PostIssue`, `MyPosts`, `JobsNear`, `JobDetail`, `Mobile` (phone overview with jobs and offers) |
| 6 · Admin | `AdminLogin`, `AdminFirstLogin`, `AdminRecover`, `Admin`, `AdminHome`, `AdminBarangayList`, `AdminBarangayPageEdit`, `AdminHelpdeskTeam`, `AdminReports`, `AdminProfile`, `AdminAI` (later) |
| Shared parts | `Header`, `AdminBar`, `Join`, `HelpdeskBar` |
| Added 16 Dec (older row, to be sorted into the rows above) | `Tour`, `About`, `Privacy`, `Terms` (public); `AdminPages`, `MayorPageEdit` (admin); `PublicBar`, `PublicFooter` (shared) |
| Mobile rows | `m-Devices` (the home page on all 8 phone sizes), then Mobile · 1 Start to Mobile · 6 Admin and Mobile · Later, each with the `m-` frames of the row above. `Assistant`, the shared bars and the `Mobile` overview have no phone frame. |

Some artboard titles in `canvas.json` still use the old product's words (jobs, offers, SMS, mayor's office). The drawings don't. The list is in [docs/follow-ups.md](docs/follow-ups.md).

## Roles

| Role | How they get in | What they can do and see |
|---|---|---|
| Visitor | Not signed in | Public pages, skills, places, verified workers' profiles and reviews. No phone numbers, documents or messages |
| User | Signs up with email, password and 2-step (authenticator recommended, backup codes) | Find workers, message them, review a worker after the worker replied. Sees their own messages and reviews |
| Worker | Signs up with email, password and 2-step | Profile, skills, availability; clearance and ID; send or fix the application; answer messages. Gives a mobile number that only the admin sees |
| Helpdesk | Invited by the admin; signs in at the staff login with an **authenticator app only** | Verify, return with reasons, reject; suspend and unsuspend with a reason; hide and restore reviews with a reason; open documents through 5-minute links (each opening logged); open a message thread only after a report |
| Admin | Log in only (no sign-up), **authenticator app only** | Everything the helpdesk does, plus: edit any record, delete accounts, invite and remove helpdesk members, edit public pages, Reports (the audit log), settings; later the admin AI. The only role that sees workers' phone numbers |

At the soft launch on 19 January 2027 everyone signs up with email; mobile sign-up and SMS codes come later. Every action by staff is written to an append-only audit log by the database itself.

## Workflows

### 1. Start (everyone)
1. Log in (`Auth`) or sign up as a user or a worker (`SignUp`).
2. Two-step: set up an authenticator and backup codes (`TwoFactor`); enter a code (`Verify`).
3. Forgot the password or lost the authenticator: `Recover`. Nobody resets their own 2-step login; the helpdesk checks the person's ID first.
4. Staff (admin and helpdesk) use the staff login instead (`AdminLogin`, `AdminFirstLogin`, `AdminRecover`).

### 2. Public pages (anyone)
Home (`Main`) → Skills directory (`Skills`) or Browse by place (`Places`) → `Province` → `City` (with the mayor's page `MayorPage`, content only) → `Barangay` (officials and projects as content, workers verified there) → Worker profile (`Profile`: verified by SkillsPinas, skills, barangay, rating and reviews; "Message" is the only contact). Also `Tour` (demo start), `About`, `Privacy`, `Terms`.

### 3. User: find a worker and hire directly
1. Sign up with email, password and 2-step, and pick a home barangay (`JoinUser`).
2. Find workers (`GetHelp`): by skill, distance from the home barangay's centre point (5, 10, 15 or 25 km), sorted by distance or rating, with a minimum rating. Soft launch: a list. The drawn map and "Ask AI from a photo" come later.
3. Message a worker (`Messages`): text only; block or report a thread.
4. Once the worker has replied, leave a review (`ReviewForm`: 1–5 stars, an optional comment). If the helpdesk hides it, the author sees why and can edit it, and the edit goes back for a check.
5. Throughout: `Notifications`, `UserProfile` (home barangay, 2-step, reviews written), `Settings`. The AI helper (`Assistant`) is hidden until the user AI arrives.

### 4. Worker: get verified and get messages
1. Sign up with email, password and 2-step, and pick any barangay (`JoinWorker`).
2. Register (`Register`): skills, a mobile number (admin only), the barangay clearance with its issue date, a valid ID with its type (PhilSys, driver's licence, passport, UMID, postal ID, voter's ID, PRC), the attestation, then send to SkillsPinas for checking. Soft launch: SAMPLE documents only.
3. My application (`WorkerStatus`): unfinished, waiting for check, returned (reasons and the documents to send again), rejected, verified, suspended.
4. Once verified: `WorkerHome` (status, availability, rating and reviews, clearance date, recent messages) and `Messages`.

### 5. Helpdesk: verify workers and look after reviews
1. Home and queue (`Helpdesk`): counts, tabs Waiting, Returned, Verified and Suspended, search by name or barangay, oldest first.
2. A worker's page (`HelpdeskWorker`): the clearance (issued within 6 months; confirmed by phoning the barangay hall or scanning its QR code, at least one before Verify), the valid ID and its type, documents through 5-minute links, history. Decide: **Verify** (the profile goes public and the worker gets an email), **Return with reasons** (documents to send again, plus a note only staff see), or **Reject** with a reason. Suspend and unsuspend a verified worker with a reason.
3. Reviews (`HelpdeskReviews`): newest, reported, awaiting check; hide or restore with a reason code. Nobody edits a user's words.

### 6. Admin: run the platform
1. Log in with the authenticator (`AdminLogin`); the overview (`Admin`) and tiles (`AdminHome`).
2. Helpdesk team (`AdminHelpdeskTeam`): invite by email, resend or revoke invites, disable, enable or remove members with a reason.
3. Places and public pages: barangay list with centre points (`AdminBarangayList`), edit a barangay page (`AdminBarangayPageEdit`), officials as page content (`AdminPages`), the mayor page (`MayorPageEdit`).
4. Reports (`AdminReports`): the audit log with filters (who, role, action, record, reason code, time, via; never contents) and counts from product events. Custom AI reports and Excel, PDF or Word export come later.
5. People and roles (`AdminProfile`): what each role may do.
6. Later: the admin AI (`AdminAI`): chat with a model picker; any change it proposes needs the admin's Confirm and is logged as "via AI".

### How the roles connect
A worker signs up and sends a clearance and an ID → the helpdesk checks them, phoning the barangay hall or scanning the QR code → **verified** (the profile goes public), **returned** (the worker fixes and sends again) or **rejected** → a user searches by skill and distance → messages the worker → the worker replies → the user reviews the worker → the helpdesk hides or restores reviews that break the rules → the admin manages the helpdesk team, edits any record and reads Reports. Every staff action lands in the audit log.

## Shared parts
- `Header`: top bar on public, user and worker screens (Find workers, Messages, Worker home, Places).
- `AdminBar`: bar on admin screens (Barangays, Workers, Helpdesk team, Reviews, Reports, People & roles, AI later; "View as" user, worker or helpdesk).
- `HelpdeskBar`: bar on helpdesk screens (Queue, Workers, Reviews, Sign out).
- `Join`: the role sign-up and staff login part behind `JoinUser`, `JoinWorker`, `JoinHelpdesk`, `AdminLogin` and `AdminFirstLogin`.
- `Auth` (in row 1, also a component): the log-in screen, and behind `SignUp`, `Verify` and `TwoFactor`. `Recover` is likewise behind `AdminRecover`.
- `Assistant`: the AI helper panel (hidden at the soft launch).
- `PublicBar` and `PublicFooter`: bar and footer on the public pages.

## Later (after the soft launch)
Job posts, quotes and bookings (`PostIssue`, `MyPosts`, `JobsNear`, `JobDetail`, the `Mobile` overview) come first, as story P.16: [docs/phases/phase-jobs.md](docs/phases/phase-jobs.md). The drawings are from before the pivot and are updated before each slice. Also later: the admin AI, the user AI (photo of the problem → skill needed → well-rated workers nearby), subscriptions and payments (Stripe, GCash), SMS and mobile sign-up, Android and iOS apps.
