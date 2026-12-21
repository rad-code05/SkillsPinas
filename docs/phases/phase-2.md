# Phase 2 — Captain & officials (kickoff)

**Status:** agreed at the kickoff on 2026-12-16 (session 16, after the Phase 1 sign-off the same day). The stories are GitHub Issues #43–#47 (label `story`, milestone "Phase 2 — Captain & officials"), approved by the user on 2026-12-17 (CLAUDE.md rule 7a). The canvas pass 2.0 started at once (user). Canvas pass 2.0 approved by the user and saved on 2026-12-17 (canvas version `1797485529-fbb2`, hashes in `design/canvas-tools/canvas-hashes.txt`).

**Demo at the end of the phase:** the admin invites a captain for a Surigao City barangay; the captain joins with the emailed code, a government ID and an authenticator app; the admin confirms the office with DILG, checks the documents and activates the barangay (or returns it with reasons); the captain fills in the barangay page (hall, kagawads and other officials, projects, photos with consent). One barangay is ready for workers.

---

## 1. Scope

### What Phase 2 delivers
The admin can invite a barangay captain, check who they are and activate their barangay; the captain can sign in safely and set up the barangay's page. Everything Phase 3 needs (an activated barangay with an approver account) exists at the end.

### Stories in build order (slices are estimates)

| Story | Serves | What | Slices |
|---|---|---|---|
| 2.0 Canvas pass | — | The decisions below drawn on the canvas: one admin gate with the DILG tick, the captain's join with ID required and two optional documents, backup codes, waiting / returned / re-upload screens, officials as page content, `phase=2` variants | 1–2 (design) |
| 2.1 Admin invites a captain | Admin | Invite form → code by email (7 days) → sent-invites list with resend and revoke | 2 |
| 2.2 Captain joins | Captain | Code → password, authenticator, backup codes → documents (ID required, oath and proclamation optional) + attestation → "Sent for checking"; waiting / returned / re-upload on later sign-ins; 24-hour cleanup of unfinished uploads | 4 (actual 6, 7 if 2.2.6 is needed: the security and sign-in cases; 2026-12-21) |
| 2.3 Admin checks and activates | Admin, captain | Queue → documents through 5-minute links → DILG tick → activate, return with reasons, or reject; email to the captain each time | 2 (forecast 3 on 2026-12-21: it also takes the barangay list's search and sort fixes and the captain's returned, rejected and activated screens) |
| 2.5 Captain sets up the barangay page | Captain, admin | About, hall, officials as page content, projects, cover photo; photos processed and with consent; the admin can edit on the captain's behalf | 3 |
| | | **Total** | **12–13** |

**Moved out:** 2.4 *Replace officials after an election* (#48, milestone February) → February (no barangay election before 29 January). **Representative approvers** (new, 2026-12-16) → Phase 3, before the MVP (they approve workers; that starts in Phase 3).

### Out of scope (and where it goes)
- Representative approvers (up to 2 per barangay, invited by the admin, captain notified) → Phase 3.
- Mayor invites, the mayor page, `city_editor` → after the MVP (4m moved out on 2026-12-16 to make room for the approvers) and Phase 7.
- Worker counts, "Live", Pause / Resume, "Mark live (skip setup)", worker requirements, clearance fee → Phase 3.
- Kagawads and other officials as accounts: never (page content only).
- SMS to captains → later, when there is a budget (PH SMS gateway).
- Messages ("Ask the admin…") → Phase 5c.
- The public barangay page → Phase 4 (Phase 2 stores its content; the captain gets a preview).

## 2. Stories and acceptance criteria

Every story also meets the shared definition of done in [phase-1-stories.md](phase-1-stories.md#definition-of-done-every-story) (unit + e2e on desktop, 360 and 430 px, security checks, en/tl/ceb, screens vs canvas, reviewer + design-checker, zod at every boundary, no personal data in logs, documented PR). Each new table and storage policy gets pgTAP tests.

### 2.0 Canvas pass (design) (#43)
- [ ] One admin gate on the canvas: "Check documents and activate" (AdminInvites / AdminBarangays / BarangaySetup agree); the second gate is gone.
- [ ] The activate step has a required tick "Office confirmed with DILG on (date)" with a date field; the activated record shows who ticked it and when. Next to Activate and Return: **Reject** (ends the application; see 2.3).
- [ ] Captain's join, in this order: code → password → authenticator (QR + typed key) → backup codes with "I've saved these" (the admin's step reused) → one fresh code from the app (added 2026-12-18: setting up the app is not a 2-step login in Clerk) → documents: government ID required (no selfie), oath of office and certificate of proclamation optional, + attestation → "Sent for checking".
- [ ] Captain's screens after sign-in: finish your application (documents not uploaded yet), waiting ("Sent for checking"), returned (reasons + note, re-upload), rejected, activated (go to setup).
- [ ] Return reasons, one or more: the name doesn't match the ID; a document is unreadable or cut off; not the current office holder; other (note required).
- [ ] BarangaySetup: officials are cards (name, position, committee, photo with consent); "reviewers", permissions and "+ Invite an official" are gone.
- [ ] `phase=2` variants hide later sections (worker counts, Live, Pause / Resume, fees, messages, mayor tab).
- [ ] Every changed artboard has its `m-` phone frame; the new canvas version and its file hashes are in `design/canvas-tools/canvas-hashes.txt`.
- [ ] The user approves the canvas before 2.1's code starts.

### 2.1 Admin invites a captain (#44)
**Done 2026-12-17:** slices 2.1.0 (#50) and 2.1.1 (#51), story closed by #51. Criteria met differently are marked *Changed* (decisions in `changes/feat-2.1.0-captain-invites.md` and `changes/feat-2.1.1-sent-invites.md`).
- [x] AdminBar gains **Invites** (only sections that exist); `/[locale]/admin/invites` behind `requireRole('admin')`.
- [x] Invite form: captain's full name, email (any address: the admin confirms it with the captain by phone first; the form says so), barangay (searchable, from the 335), language of the email (en / tl / ceb). zod-checked on the server.
- [x] One open invite per barangay; a barangay that already has a captain can't be invited (2.4 handles replacements later). Both are database rules with pgTAP tests.
- [x] The invite gets a random code (at least 8 characters from an alphabet without look-alikes), stored only as a hash, valid 7 days; the email carries a link to the join page and the code.
- [x] RLS on `captain_invites`: admins only; nobody, admins included, reads `code_hash` through the API (a security-definer function checks codes); pgTAP for anon, resident, captain and a pending admin. *Changed:* the security-definer function that checks a typed code comes with 2.2's join page, its first user; `code_hash` is still never granted.
- [x] Email goes through our own `EmailSender` interface (`src/server/email/`): Resend in deployments (idempotency key per invite and send), a fake that records messages in unit tests and e2e (no real email in tests or CI). Until the domain is verified (23 December) previews use the fake as well. *Changed:* the idempotency key is per send (`captain-invite/<send id>`, 2.1.1); with `EMAIL_TRANSPORT` unset, previews and production refuse every send (invite stays Not sent) instead of using the fake, because they share the database (2.1.0); the fake writes `.outbox/` files, not a table.
- [x] If sending fails, the invite is saved as **Not sent**, the admin sees a translated message, and Resend is offered; the detail goes only to the server log.
- [x] Sent-invites list: name, email, barangay, sent, expires, status (Not sent / Sent / Used / Expired / Revoked); resend (new code, old one dead, new 7 days) and revoke, each with a confirmation. *Changed:* the confirmation is the canvas's inline panel in the row (user, 2026-12-17); cards up to 720 px; revoke only on open invites not past their date.
- [x] Every invite, resend and revoke records which admin did it and when (`captain_invite_events`).
- [x] Rate limit: at most 20 invites or resends per admin per hour (database counter, no new service): counted from `captain_invite_events` under a per-admin advisory lock.
- [x] Also in this story (gaps from the Phase 1 check, `docs/follow-ups.md`): the pending-token e2e asserts the token; the gitleaks pre-commit hook fails closed in a git worktree.

### 2.2 Captain joins (#45)
**Slices (approved by the user 2026-12-17):** 2.2.0 join page + code check (security-definer check against `code_hash`, "That code is wrong" unless the whole code matches, 10 tries per IP per hour + a global cap in a database counter keyed by a keyed hash of the IP, rows deleted after the hour) + the join link in the invite success message + non-breaking hyphens replaced (baselines refreshed) · 2.2.1 account (Clerk invitation ticket, confirmed with the user first after a Context7 check; **creating the account claims the invite: it becomes Used and a `captain_applications` row starts as unfinished**; password 15+, authenticator only, backup codes; applicant check in `src/server/auth/`) · 2.2.4 (decided 2026-12-18, built right after 2.2.1): the sign-in design nits, sign-in hero vs canvas, the AdminBar wrap at 768 px, "2-step"/"6-digit" no-wrap, the tablet step list · 2.2.2 documents (signed upload URL, CSP on the join page only, first-bytes check, aria-live progress and retry, `app.session_active()` + second factor on personal data, 24-hour cleanup: decided with the user 2026-12-19 after a Context7 check: a daily GitHub Actions job (`cleanup.yml`) holds a separate secret key in the `dev-database` environment, because only the Storage API can delete files; the app itself never holds a secret key; built in #57 with "Sign out for now", the `join_code_tries` cleanup and the LogoMark slot) · 2.2.3 (split in two, user 2026-12-20): the attestation and "Send for checking", the admins' email to `ADMIN_NOTIFY_EMAIL`, the "Sent for checking" screen, My application (unfinished and waiting), the general sign-in `/sign-in` from the admin sign-in turned into one shared flow, the later-sign-in cases (unlinked account, a reload during 2-step setup, a signed-in visitor at the join, signed out mid-upload) · 2.2.5 (story 2.2's last slice; only this PR says "Closes #45"): the email in the Clerk session token, a cap on Clerk invitations per invite, "Forgot?" for captains, the 4 reset e2e gaps, keyboard-only e2e once in Tagalog, the #45 criteria check and the flaky-test watch. The returned, rejected and activated captain screens move to 2.3 (#46).
Order: code → account → documents. Uploads then run under the captain's own verified 2-step session, so RLS protects them and no server code needs the Supabase secret key; a captain who stops halfway signs in later and carries on.
- [ ] `/[locale]/join`: enter the code (from the link or typed). Any input that isn't a whole valid code gets "That code is wrong"; used, expired and revoked are shown only when the whole code matches. At most 10 tries per IP address per hour and a global cap per hour (database counter keyed by a keyed hash of the IP, rows deleted after the hour).
- [ ] Account, created only after a valid code: the Clerk instance is invite-only, so `src/server/auth/` creates the user through Clerk's Backend API with the invite's email marked verified (the code proves the mailbox), or through a Clerk invitation ticket; the exact Clerk 7.x call is looked up in Context7 when building. Email fixed, password (15+ characters), authenticator app only (no SMS, no phone number), backup codes shown once with a required "I've saved these" (the admin's Clerk pieces reused).
  - *Clerk call, looked up in Context7 on 2026-12-17 (confirm the user's choice at 2.2's start):* **(recommended) an invitation ticket.** After the code check, `src/server/auth/` calls `clerkClient.invitations.createInvitation({ emailAddress, notify: false })` (no Clerk email; works on a Restricted instance) and hands the ticket to the browser, which calls `signUp.create({ strategy: "ticket", ticket, password })` (corrected 2026-12-18: `signUp.ticket()` takes no password in Clerk 7; the user chose the ticket the same day); the ticket verifies the email, and the password goes only between the browser and Clerk. The alternative, `clerkClient.users.createUser({ emailAddress: [email], password })` (addresses are created verified by default; our admin bootstrap uses it), would pass the captain's password through our server. Check then: the invitation's ticket and `url` fields in @clerk/backend, and how long a ticket lasts.
- [ ] Applicant check in `src/server/auth/`: a signed-in user with a captain application but no captain role yet is an **applicant**; the authenticator-only and no-phone rules apply; an applicant reaches only the join, waiting, returned and rejected screens (pgTAP and e2e: an applicant can't reach 2.5 or any captain page).
- [ ] Documents: government ID required; oath of office and certificate of proclamation optional. JPG, PNG or PDF, at most 10 MB each. The file picker accepts JPG / PNG / PDF only, so iPhones send JPEG; if a HEIC still arrives the captain sees "Choose a JPG or PDF, or take a screenshot".
- [ ] Upload goes from the browser straight to the private bucket `proof-of-office` through a signed upload URL made with the captain's own session (Storage checks the policies then; Server Actions take only 1 MB). Progress shown and announced; a failed or stalled upload can be retried with a clear message. The join page's CSP gains the Supabase host in `connect-src` (only there; pinned by the CSP unit test).
- [ ] After each upload the server reads the file's first bytes; anything that isn't a real JPG, PNG or PDF is deleted and the captain sees why. The bucket itself refuses other types and files over 10 MB.
- [ ] Attestation tick required ("The information is true and I am the current barangay captain of …").
- [ ] The application is saved as "Sent for checking"; the invite becomes Used; the admins get an email "New application to check" with the barangay and a sign-in link only (no name of the document, no document link, no ID data).
- [ ] Later sign-ins: finish-your-application, waiting, returned (reasons and note, re-upload of the named documents with the same checks), rejected, activated → setup (2.5).
- [ ] RLS: a captain sees only their own application and files; personal-data tables and storage policies also require `app.session_active()` and a verified second factor; pgTAP shows a captain can't read another barangay's application or file, and anon can't read any.
- [ ] Accessibility: labelled file inputs, upload progress and errors announced (`aria-live`), keyboard-only e2e of the whole join.
- [ ] e2e: the whole join with a fake email, fixture files (a real JPG, a PDF, a renamed non-image, an 11 MB file), the authenticator computed from the secret, at 360 and 430 px and desktop, once in Tagalog. db-errors: the join shows the error card when the database refuses. HEIC from a real iPhone is tried by hand once (expected: JPEG arrives).

### 2.3 Admin checks and activates (#46)
- [ ] Barangays list gains a **Status** column and filter using the one status list of section 4.
- [ ] *Added 2026-12-17 (user; issue #46 to be updated when 2.3.0 starts):* the list's search box matches every typed word against the barangay or its city or municipality, accent-free ("san isidro claver"); numbered barangays sort naturally ("Barangay 2" before "Barangay 10"); only one "Clear filters" link while the no-match card shows (docs/follow-ups.md).
- [ ] Application screen: the captain's name, email, barangay, attestation time, and each uploaded document, opened through a link that lasts 5 minutes (never public, never cached, never logged). The admin pages' CSP gains the Supabase storage host in `img-src` (and for PDFs only what the viewer needs: opened in a new tab, not embedded), pinned by the CSP unit test.
- [ ] **Activate** needs the tick "Office confirmed with DILG on (date)" with the date; the app stores the tick, the date, the admin who activated, and when. Then: barangay → activated, captain role granted with a term start, email to the captain (no document data).
- [ ] **Return** needs at least one reason ("Other" needs a note); email to the captain with the reasons; status → returned. A re-upload brings it back to the queue.
- [ ] **Reject** (user, 2026-12-16): ends the application for good (e.g. not the office holder), with a reason; the barangay can be invited again; the files are deleted after the retention period; email to the applicant.
- [ ] Only admins can activate, return or reject (database function checking `app.is_admin()`; pgTAP for resident, captain, applicant, pending and no-2FA admin).
- [ ] Accessibility: the reasons are a labelled checkbox group; keyboard-only e2e of activate and return.
- [ ] e2e: activate (with and without the tick), return with reasons, re-upload, activate, reject; the captain's screens follow each step. db-errors: the queue and the application screen show the error card.

### 2.5 Captain sets up the barangay page (#47)
- [ ] `/[locale]/barangay/setup` (captain of that barangay) and the same form for the admin from the application screen ("Updated by the SkillsPinas admin" shown on the page when the admin saved last).
- [ ] Sections: about (short text), hall (address, hotline, office hours), officials (name, position, committee, optional photo), projects (title, status, % done, optional photo), cover photo.
- [ ] Every **official's** photo needs a consent tick ("This person agreed to have their photo shown publicly"), stored with who ticked it and when; without it the photo isn't saved. Project and cover photos have a "People can be recognised in this photo" toggle; when on, the same consent tick is required.
- [ ] Photos: JPG, PNG or WebP up to 10 MB and 40 megapixels (sharp's `limitInputPixels`), uploaded to the private `incoming` bucket through a signed URL; the server checks the bytes, auto-rotates, resizes to at most 1200 px, re-encodes to WebP (sharp strips all metadata, including location), saves it under a random name to the **private** bucket `barangay-photos` and deletes the original. Processing that fails (corrupt file, too many pixels, HEIC) deletes the upload and shows a clear message. Phase 4 makes the bucket (or a published copy) public.
- [ ] Removing a photo, or a withdrawn consent, deletes the stored image.
- [ ] Preview of the page as the public will see it, with the photos through short-lived signed links (CSP `img-src` gains the storage host on that page, pinned by the CSP unit test). The public page itself is Phase 4.
- [ ] RLS: the captain edits only their barangay's page rows; the admin edits any; the public reads nothing until Phase 4.
- [ ] Once the page has an about text, hall details and at least one official, the barangay shows as "ready for workers" (derived, not stored; Phase 3 opens it).
- [ ] Accessibility: labelled fields, consent ticks and toggles; keyboard-only e2e of adding an official.
- [ ] e2e: fill in every section, a photo with and without consent, a corrupt photo, an admin edit; db-errors: the setup form shows the error card; pgTAP for the page tables.

## 3. Technologies (versions checked 2026-12-16; the newest release that is ≥ 7 days old)

| Need | Choice | Version to pin | Note |
|---|---|---|---|
| Email (invite, new application, activated, returned, rejected) | Resend; our own small template function | resend 6.43.1 | **Changed 2026-12-17 (user): no React Email.** `react-email` 6 bundles its preview CLI's dependencies (socket.io, esbuild, tailwindcss…) into the runtime tree; our five emails are short notices, so one unit-tested function builds escaped HTML plus plain text from the en/tl/ceb messages. `resend.emails.send(payload, { idempotencyKey })` per invite and send; it resolves to `{ data, error }` and doesn't throw on API refusals, so `error` is checked. Behind `EmailSender`; tests use the fake. Emails carry no ID data or document links. Domain verified on 23 December; free tier (3,000 emails / month) is enough. |
| Proof of office | Supabase Storage, **private** bucket `proof-of-office` | supabase-js 2.120.0 (installed) | Bucket limits 10 MB, JPG / PNG / PDF. Signed upload URLs made with the captain's own session: Storage checks the policies when the URL is made (needs INSERT), the URL lasts 2 hours. Policies key on the folder (application id) and our `app.*` helpers: Clerk user ids aren't UUIDs, so `auth.uid()` and the `owner` column can't be used (Supabase third-party auth docs). Admins read through 5-minute signed URLs. |
| Officials' and project photos | Supabase Storage, private `incoming` and private `barangay-photos` (processed images only) | — | Original goes to `incoming` by signed URL; the server processes it, stores the result under a random name and deletes the original. Public only from Phase 4. |
| Image processing | sharp | 0.35.6 | `autoOrient()`, resize ≤ 1200 px, WebP, `limitInputPixels`; all metadata stripped unless `keepMetadata()` (sharp docs). Re-encoding also defuses files that only pretend to be images. The prebuilt binaries don't decode HEIC. |
| File type from bytes | small own check of the magic bytes (JPG, PNG, PDF, WebP) | — | No package needed for four types; unit-tested. |
| Sign-in for captains | Clerk, as for admins | @clerk/nextjs 7.12.4 (installed) | Authenticator only, backup codes, no SMS. Account created by `src/server/auth/` after the code check (Backend API user with a verified email, or an invitation ticket; call checked in Context7 when building 2.2). |
| Upload size | Next.js Server Actions take 1 MB by default (`serverActions.bodySizeLimit`) | next 16.5.1 (installed) | Files never go through a Server Action or our functions. |

No new paid service. CLAUDE.md's stack table is updated when the packages are installed (2.1).

## 4. Workflow chart

```mermaid
flowchart TD
  A[Admin: phones the captain, confirms the email] --> B[Admin: invite form<br/>name, email, barangay, language]
  B -->|code by email, 7 days| C[Captain: enter code]
  C -->|wrong| C
  B -.->|expired or revoked: admin resends| B
  C --> D[Password + authenticator app + backup codes]
  D --> E[Upload government ID<br/>+ optional oath, proclamation<br/>+ attestation]
  E --> F[Captain: Sent for checking<br/>email to admins]
  F --> G{Admin checks documents<br/>and confirms office with DILG}
  G -->|Return with reasons + note<br/>email to captain| H[Captain: sees reasons, uploads again]
  H --> G
  G -->|Reject with reason<br/>barangay can be invited again| X[Application closed]
  G -->|Tick 'Office confirmed with DILG on date'<br/>Activate, email to captain| I[Barangay activated<br/>captain role, term start]
  I --> J[Captain or admin: barangay page<br/>about, hall, officials, projects, photos with consent]
  J --> K[Ready for workers<br/>Phase 3: representative approvers, worker sign-up]
```

### Data hand-offs
`captain_invites` (barangay, name, email, language, code hash, expires, status, created by) → `captain_applications` (invite, user, barangay, status, attestation time, return reasons and note, reject reason, DILG confirmed on + by, decided by + when) → `application_documents` (application, kind: id / oath / proclamation, storage path, type, size) → `user_roles` (captain, barangay, term start) → `barangay_pages`, `barangay_officials`, `barangay_projects` (each photo with its consent: who, when).

**One status list** for a barangay, used by the list filter, the database and the screens: `not_invited` → `invited` → `awaiting_check` → `returned` → `activated` (or back to `not_invited` after a reject or a revoked / expired invite). `not_invited` is shown as "Not activated"; after a reject the application's record (reason, admin, date) is kept and shown with it. "Ready for workers" is derived from the page content, not stored.

## 5. Data and privacy

- **New personal data:** captain's name and email (invite); government ID and optional oath and proclamation (sensitive: private bucket, admins only, 5-minute links, never in logs or emails, never sent to Sentry); officials' names, positions and photos (shown publicly from Phase 4, photos only with recorded consent); a keyed hash of IP addresses for rate limits.
- **Collected less on purpose:** no selfie with the ID (user, 2026-12-16); no phone numbers on captain accounts.
- **Retention (pending the lawyer):** recommended default until the lawyer answers: proof-of-office files deleted 30 days after the barangay is activated or the application is rejected, or 30 days after the last return if the captain never re-uploads; the decision, who made it, the DILG date and the document *kinds* are kept. Without waiting for the lawyer: `incoming` originals and the files of a join left unfinished (no "Sent for checking") are deleted after 24 hours, and rate-limit rows after their hour; this cleanup job comes with 2.2. The rest of the deletion job comes once the lawyer confirms. **Decided (user, 2026-12-16):** no real captain's documents are collected before the lawyer's answer, except for the real-use test in the last week of January, with the captain's written consent; revisited at go-live. Brief for the lawyer: a private page (link in the kickoff PR).
- **RLS:** captains see only their own application, files and barangay page rows (with an active, 2-step-verified session for personal data); admins see all; the public sees nothing from Phase 2 until Phase 4 publishes page content.
- **Rate limits:** code checks (10 per IP per hour + a global cap), invites (20 per admin per hour), uploads (one signed URL per document slot at a time).
- **Logs and emails:** error codes and ids only; never names, emails, codes, file names, document data or tokens.

## 6. Testing

Per story as in Phase 1 (unit, e2e on desktop + 360 + 430 px, pgTAP for every new table, function and storage policy, `toHaveScreenshot` for the new screens). New in Phase 2:
- **Fake email sender:** records messages in memory (unit) or as JSON files in the git-ignored `.outbox/` folder (e2e; changed from "a local table" on 2026-12-17, so no table holds plain codes); e2e reads the invite code from it. No real email in tests or CI.
- **Fixture files:** a real JPG, PNG and PDF, an 11 MB file, a text file renamed `.jpg`, and a corrupt image.
- **Storage policies in pgTAP:** a captain can't read another barangay's files; anon can't read any proof file; only admins create read links.
- **db-errors:** the join, the queue, the application screen and the setup form each show the error card when the database refuses.
- **Accessibility and language:** keyboard-only e2e of the join, the return-reasons form and adding an official; one e2e run of the join in Tagalog.

## 7. Questions and decisions from the kickoff

All answered on 2026-12-16 (user); recorded in `changes/docs-phase-2-kickoff.md`.

1. **One admin gate**: "check documents and activate", then setup, then open for workers.
2. **Email only** for captains (invite and notices); SMS later when there is a budget. Any email address; the admin confirms it with the captain by phone before sending.
3. **Documents**: government ID required, no selfie; oath of office and certificate of proclamation optional (Claude recommended requiring at least one of them: an ID proves who, not the office). Instead the admin must tick **"Office confirmed with DILG on (date)"** before activating; who ticked it and when is stored. Return reasons: the name doesn't match the ID; a document is unreadable or cut off; not the current office holder; other (note required).
4. **Kagawads and other officials are page content only** (names, positions, photos on the public page). **New:** up to **2 representative approvers** per barangay approve or return workers besides the captain; the **admin** invites them, the captain is emailed when one is added or removed. Proposed rules: authenticator-only sign-in, no page editing, no inviting, access ends with the captain's term, every approval records which account approved. Built **before the MVP, in Phase 3** (Claude recommended February); 4m moves out of the MVP to make room.
5. **Captain's sign-in**: invite email (fixed), password (15+), authenticator only, backup codes; returning sign-in and recovery as for admins. **Order (user, 2026-12-16, after the review):** the account comes before the documents, so uploads run under the captain's own 2-step session (no secret key).
6. **Proof files**: JPG, PNG or PDF, up to 10 MB each, uploaded straight to Storage by signed URL, type checked from the bytes.
7. **2.4 moves to February.**
8. **Canvas pass 2.0 by Claude**, started at once (2026-12-16); the user approves it before 2.1.

## 8. Does 29 January fit?

Capacity: 17 December – 28 January has 31 weekdays; minus 24, 25, 30, 31 December and 1 January = **26 working days ≈ 39 slices** at 1.5 a day; about half of 23 December goes to the domain and Resend, so **≈ 38**.

| Work | Slices |
|---|---|
| Phase 2 (2.0, 2.1, 2.2, 2.3, 2.5) | 12–13 (forecast about 16 on 2026-12-21) |
| Phase 3 worker (sign-up picking an open barangay, skills + documents, approve or return, status page, worker home, roster renew / suspend; Privacy and Terms before the first public sign-up) | 11–12 |
| Phase 3: representative approvers (new) | 2–3 |
| Go-live readiness (Clerk production, production Supabase, admins again) | 1 |
| Phase 4 public (home, skills, places → province → city → barangay, worker profile, About, Tour) | 6–7 |
| ~~4m mayor page + editor~~ (moved out, 2026-12-16) | 0 |
| 5a resident: sign-up (mobile + SMS), find by skill and barangay, contact | 5–6 |
| **Total** | **37–42** |

**Changed 2026-12-17 (user): no real use before the presentation (test data only), so the 22 January go-live line below no longer applies.** **Plainly: it fits only if the estimates hold at their low end; there is no slack.** Real use (1 city, 2 barangays) in the last week of January needs Phases 2, 3 and go-live by about 22 January: 22 working days ≈ 33 slices against 26–29 needed, which fits.

If we slip, next in the agreed cut order:
1. **5a without the map** (find by skill and barangay, contact by phone; the map also still lacks a tile provider): −1 to −2. Recommended now, since the map's tile provider is still open.
2. **5a's find-and-contact** (resident sign-up stays: it is on the never-cut list): −3 to −4.
3. After that, only scope inside stories (e.g. projects' photos in 2.5) — never captain or worker registration, resident sign-up or the home page.

Every day off beyond the five costs about 1.5 slices.
