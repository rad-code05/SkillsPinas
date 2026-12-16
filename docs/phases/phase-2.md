# Phase 2 — Captain & officials (kickoff)

**Status:** agreed at the kickoff on 2026-12-16 (session 16, after the Phase 1 sign-off the same day). The stories go into GitHub Issues (label `story`, milestone Phase 2) for the user's approval (CLAUDE.md rule 7a). The canvas pass 2.0 started at once (user).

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
| 2.2 Captain joins | Captain | Code → documents (ID required, oath and proclamation optional) + attestation → password, authenticator, backup codes → "Sent for checking"; waiting / returned / re-upload on later sign-ins | 4 |
| 2.3 Admin checks and activates | Admin, captain | Queue → documents through 5-minute links → DILG tick → activate, or return with reasons; email to the captain either way | 2 |
| 2.5 Captain sets up the barangay page | Captain, admin | About, hall, officials as page content, projects, cover photo; photos processed and with consent; the admin can edit on the captain's behalf | 3 |
| | | **Total** | **12–13** |

**Moved out:** 2.4 *Replace officials after an election* → February (no barangay election before 29 January). **Representative approvers** (new, 2026-12-16) → Phase 3, before the MVP (they approve workers; that starts in Phase 3).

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

### 2.0 Canvas pass (design)
- [ ] One admin gate on the canvas: "Check documents and activate" (AdminInvites / AdminBarangays / BarangaySetup agree); the second gate is gone.
- [ ] The activate step has a required tick "Office confirmed with DILG on (date)" with a date field; the activated record shows who ticked it and when.
- [ ] Captain's join: government ID required (no selfie), oath of office and certificate of proclamation optional; attestation ("This is true; I am the current barangay captain"); then password, authenticator (QR + typed key), backup codes with "I've saved these" (the admin's step reused).
- [ ] Captain's screens after sign-in: waiting ("Sent for checking"), returned (reasons + note, re-upload), activated (go to setup).
- [ ] Return reasons, one or more: the name doesn't match the ID; a document is unreadable or cut off; not the current office holder; other (note required).
- [ ] BarangaySetup: officials are cards (name, position, committee, photo with consent); "reviewers", permissions and "+ Invite an official" are gone.
- [ ] `phase=2` variants hide later sections (worker counts, Live, Pause / Resume, fees, messages, mayor tab).
- [ ] Every changed artboard has its `m-` phone frame; the new canvas version and its file hashes are in `design/canvas-tools/canvas-hashes.txt`.
- [ ] The user approves the canvas before 2.1's code starts.

### 2.1 Admin invites a captain
- [ ] AdminBar gains **Invites** (only sections that exist); `/[locale]/admin/invites` behind `requireRole('admin')`.
- [ ] Invite form: captain's full name, email (any address: the admin confirms it with the captain by phone first; the form says so), barangay (searchable, from the 335). zod-checked on the server.
- [ ] One open invite per barangay; a barangay that already has a captain can't be invited (2.4 handles replacements later). Both are database rules with pgTAP tests.
- [ ] The invite gets a random code (at least 8 characters from an alphabet without look-alikes), stored only as a hash, valid 7 days; the email carries a link to the join page and the code, in the language the admin chose for the captain (en / tl / ceb).
- [ ] Email goes through our own `EmailSender` interface (`src/server/email/`): Resend in deployments, a fake that records messages in unit tests and e2e (no real email in tests or CI). Until the domain is verified (23 December) previews use the fake as well.
- [ ] Sent-invites list: name, email, barangay, sent, expires, status (Sent / Used / Expired / Revoked); resend (new code, old one dead, new 7 days) and revoke, each with a confirmation.
- [ ] Every invite, resend and revoke records which admin did it and when.
- [ ] Rate limit: at most 20 invites or resends per admin per hour (database counter, no new service).
- [ ] Also in this story (gaps from the Phase 1 check, `docs/follow-ups.md`): the pending-token e2e asserts the token; the gitleaks pre-commit hook fails closed in a git worktree.

### 2.2 Captain joins
- [ ] `/[locale]/join`: enter the code (from the link or typed). Wrong, used, expired or revoked codes each get a clear, translated message that doesn't say whether a code exists for another barangay. 5 wrong tries per code and 10 per IP address per hour, then wait (database counter).
- [ ] Documents: government ID required; oath of office and certificate of proclamation optional. JPG, PNG or PDF, at most 10 MB each.
- [ ] Upload goes from the browser straight to the private bucket `proof-of-office` through a signed upload URL made by our server after it checked the code (Server Actions take only 1 MB). The join page's CSP gains the Supabase host in `connect-src` (only there).
- [ ] After each upload the server reads the file's first bytes; anything that isn't a real JPG, PNG or PDF is deleted and the captain sees why. The bucket itself refuses other types and files over 10 MB.
- [ ] Attestation tick required ("The information is true and I am the current barangay captain of …").
- [ ] Account: the email from the invite (fixed), password (15+ characters), authenticator app only (no SMS, no phone number), backup codes shown once with a required "I've saved these" (the admin's Clerk pieces reused). `requireRole('captain')` applies the same authenticator and no-phone rules as for admins.
- [ ] The application is saved as "Sent for checking"; the invite becomes Used; the admins get an email "New application to check".
- [ ] Later sign-ins: waiting screen; returned screen with the reasons and note and a re-upload of the named documents (same checks); activated → setup (2.5).
- [ ] RLS: a captain sees only their own application and files; pgTAP shows a captain can't read another barangay's application or file, and anon can't read any.
- [ ] e2e: the whole join with a fake email, fixture files (a real JPG, a PDF, a renamed non-image), the authenticator computed from the secret, at 360 and 430 px and desktop. HEIC from a real iPhone is tried by hand once.

### 2.3 Admin checks and activates
- [ ] Barangays list gains a **Status** column and filter (not activated / awaiting check / returned / activated).
- [ ] Application screen: the captain's name, email, barangay, attestation time, and each uploaded document, opened through a link that lasts 5 minutes (never public, never cached, never logged).
- [ ] **Activate** needs the tick "Office confirmed with DILG on (date)" with the date; the app stores the tick, the date, the admin who activated, and when. Then: barangay → activated, captain role granted with a term start, email to the captain.
- [ ] **Return** needs at least one reason ("Other" needs a note); email to the captain with the reasons; status → returned. A re-upload brings it back to the queue.
- [ ] Only admins can activate or return (database function checking `app.is_admin()`; pgTAP for resident, captain, pending and no-2FA admin).
- [ ] e2e: activate (with and without the tick), return with reasons, re-upload, activate; the captain's screens follow each step.

### 2.5 Captain sets up the barangay page
- [ ] `/[locale]/barangay/setup` (captain of that barangay) and the same form for the admin from the application screen ("Updated by the SkillsPinas admin" shown on the page when the admin saved last).
- [ ] Sections: about (short text), hall (address, hotline, office hours), officials (name, position, committee, optional photo), projects (title, status, % done, optional photo), cover photo.
- [ ] Every photo of a person needs a consent tick ("This person agreed to have their photo shown publicly"), stored with who ticked it and when; without it the photo isn't saved.
- [ ] Photos: uploaded to a private `incoming` folder through a signed URL, then the server checks the bytes, auto-rotates, resizes to at most 1200 px, re-encodes to WebP (sharp strips all metadata, including location), saves it to the public bucket `barangay-photos` and deletes the original. No request-body limit applies (the photo never goes through our function).
- [ ] Preview of the page as the public will see it (the public page itself is Phase 4).
- [ ] RLS: the captain edits only their barangay's page rows; the admin edits any; the public reads nothing until Phase 4.
- [ ] Once the page has an about text, hall details and at least one official, the barangay is "ready for workers" (Phase 3 opens it).
- [ ] e2e: fill in every section, a photo with and without consent, an admin edit; pgTAP for the page tables.

## 3. Technologies (versions checked 2026-12-16; the newest release that is ≥ 7 days old)

| Need | Choice | Version to pin | Note |
|---|---|---|---|
| Email (invite, new application, activated, returned) | Resend + React Email | resend 6.43.0; react-email 6.11.19 | React Email 6 is one package: components and `render` (HTML and plain text) come from `react-email` (no `@react-email/components`). `resend.emails.send` with an idempotency key per message. Behind `EmailSender`; tests use the fake. Domain verified on 23 December; free tier (3,000 emails / month) is enough. |
| Proof of office | Supabase Storage, **private** bucket `proof-of-office` | supabase-js 2.120.0 (installed) | Bucket limits 10 MB, JPG / PNG / PDF. Signed upload URLs: Storage checks the policies when the URL is made (needs INSERT), the URL lasts 2 hours. Policies key on the folder (application id) and our `app.*` helpers: Clerk user ids aren't UUIDs, so `auth.uid()` and the `owner` column can't be used (Supabase third-party auth docs). Admins read through 5-minute signed URLs. |
| Officials' and project photos | Supabase Storage, **public** bucket `barangay-photos` (processed images only) + private `incoming` | — | Original goes to `incoming` by signed URL; the server processes and deletes it. |
| Image processing | sharp | 0.35.6 | `autoOrient()`, resize ≤ 1200 px, WebP; all metadata stripped unless `keepMetadata()` (sharp docs). Re-encoding also defuses files that only pretend to be images. |
| File type from bytes | small own check of the magic bytes (JPG, PNG, PDF, WebP) | — | No package needed for four types; unit-tested. |
| Sign-in for captains | Clerk, as for admins | @clerk/nextjs 7.12.4 (installed) | Authenticator only, backup codes, no SMS. |
| Upload size | Next.js Server Actions take 1 MB by default (`serverActions.bodySizeLimit`) | next 16.5.1 (installed) | Files never go through a Server Action; check Vercel's function request-body limit when building 2.5 (not needed by this design). |

No new paid service.

## 4. Workflow chart

```mermaid
flowchart TD
  A[Admin: phones the captain, confirms the email] --> B[Admin: invite form<br/>name, email, barangay]
  B -->|code by email, 7 days| C[Captain: enter code]
  C -->|wrong, used, expired or revoked| C
  C --> D[Upload government ID<br/>+ optional oath, proclamation<br/>+ attestation]
  D --> E[Password + authenticator app + backup codes]
  E --> F[Captain: Sent for checking<br/>email to admins]
  F --> G{Admin checks documents<br/>and confirms office with DILG}
  G -->|Return with reasons + note<br/>email to captain| H[Captain: sees reasons, uploads again]
  H --> G
  G -->|Tick 'Office confirmed with DILG on date'<br/>Activate, email to captain| I[Barangay activated<br/>captain role, term start]
  I --> J[Captain or admin: barangay page<br/>about, hall, officials, projects, photos with consent]
  J --> K[Ready for workers<br/>Phase 3: representative approvers, worker sign-up]
```

### Data hand-offs
`captain_invites` (barangay, name, email, language, code hash, expires, status, created by) → `captain_applications` (invite, Clerk-linked user, barangay, status, attestation time, return reasons and note, DILG confirmed on + by, decided by + when) → `application_documents` (application, kind: id / oath / proclamation, storage path, type, size) → `user_roles` (captain, barangay, term start) → `barangays.status` (not activated → awaiting check → returned → activated) → `barangay_pages`, `barangay_officials`, `barangay_projects` (each photo with its consent: who, when).

## 5. Data and privacy

- **New personal data:** captain's name and email (invite); government ID and optional oath and proclamation (sensitive: private bucket, admins only, 5-minute links, never in logs, never sent to Sentry); officials' names, positions and photos (public by design, photos only with recorded consent).
- **Collected less on purpose:** no selfie with the ID (user, 2026-12-16); no phone numbers on captain accounts.
- **Retention (pending the lawyer):** recommended default until the lawyer answers: proof-of-office files deleted 30 days after the barangay is activated, or 30 days after the last return if the captain never re-uploads; the decision, who made it, the DILG date and the document *kinds* are kept. Until the lawyer confirms, nothing is deleted automatically (the job comes in a later slice). Recommended (Claude, to confirm with the user): collect no real captain's documents before the lawyer's answer, except for the real-use test in the last week of January, with the captain's written consent.
- **RLS:** captains see only their own application, files and barangay page rows; admins see all; the public sees nothing from Phase 2 until Phase 4 publishes page content.
- **Rate limits:** code checks (5 per code, 10 per IP per hour), invites (20 per admin per hour), uploads (one signed URL per document slot at a time).
- **Logs:** error codes and ids only; never names, emails, codes, file names or tokens.

## 6. Testing

Per story as in Phase 1 (unit, e2e on desktop + 360 + 430 px, pgTAP for every new table, function and storage policy, `toHaveScreenshot` for the new screens). New in Phase 2:
- **Fake email sender:** records messages in memory (unit) or in a local table (e2e); e2e reads the invite code from it. No real email in tests or CI.
- **Fixture files:** a real JPG, PNG and PDF, an 11 MB file, and a text file renamed `.jpg`.
- **Storage policies in pgTAP:** a captain can't read another barangay's files; anon can't read any proof file; only admins create read links.
- **db-errors:** the queue and the application screen each show the error card when the database refuses.

## 7. Questions and decisions from the kickoff

All answered on 2026-12-16 (user); recorded in `changes/docs-phase-2-kickoff.md`.

1. **One admin gate**: "check documents and activate", then setup, then open for workers.
2. **Email only** for captains (invite and notices); SMS later when there is a budget. Any email address; the admin confirms it with the captain by phone before sending.
3. **Documents**: government ID required, no selfie; oath of office and certificate of proclamation optional (Claude recommended requiring at least one of them: an ID proves who, not the office). Instead the admin must tick **"Office confirmed with DILG on (date)"** before activating; who ticked it and when is stored. Return reasons: the name doesn't match the ID; a document is unreadable or cut off; not the current office holder; other (note required).
4. **Kagawads and other officials are page content only** (names, positions, photos on the public page). **New:** up to **2 representative approvers** per barangay approve or return workers besides the captain; the **admin** invites them, the captain is emailed when one is added or removed. Proposed rules: authenticator-only sign-in, no page editing, no inviting, access ends with the captain's term, every approval records which account approved. Built **before the MVP, in Phase 3** (Claude recommended February); 4m moves out of the MVP to make room.
5. **Captain's sign-in**: invite email (fixed), password (15+), authenticator only, backup codes; returning sign-in and recovery as for admins.
6. **Proof files**: JPG, PNG or PDF, up to 10 MB each, uploaded straight to Storage by signed URL, type checked from the bytes.
7. **2.4 moves to February.**
8. **Canvas pass 2.0 by Claude**, started at once (2026-12-16); the user approves it before 2.1.

## 8. Does 29 January fit?

Capacity: 17 December – 28 January has 31 weekdays; minus 24, 25, 30, 31 December and 1 January = **26 working days ≈ 39 slices** at 1.5 a day; about half of 23 December goes to the domain and Resend, so **≈ 38**.

| Work | Slices |
|---|---|
| Phase 2 (2.0, 2.1, 2.2, 2.3, 2.5) | 12–13 |
| Phase 3 worker (sign-up picking an open barangay, skills + documents, approve or return, status page, worker home, roster renew / suspend; Privacy and Terms before the first public sign-up) | 11–12 |
| Phase 3: representative approvers (new) | 2–3 |
| Go-live readiness (Clerk production, production Supabase, admins again) | 1 |
| Phase 4 public (home, skills, places → province → city → barangay, worker profile, About, Tour) | 6–7 |
| ~~4m mayor page + editor~~ (moved out, 2026-12-16) | 0 |
| 5a resident: sign-up (mobile + SMS), find by skill and barangay, contact | 5–6 |
| **Total** | **37–42** |

**Plainly: it fits only if the estimates hold at their low end; there is no slack.** Real use (1 city, 2 barangays) in the last week of January needs Phases 2, 3 and go-live by about 22 January: 22 working days ≈ 33 slices against 26–29 needed, which fits.

If we slip, next in the agreed cut order:
1. **5a without the map** (find by skill and barangay, contact by phone; the map also still lacks a tile provider): −1 to −2. Recommended now, since the map's tile provider is still open.
2. **5a's find-and-contact** (resident sign-up stays: it is on the never-cut list): −3 to −4.
3. After that, only scope inside stories (e.g. projects' photos in 2.5) — never captain or worker registration, resident sign-up or the home page.

Every day off beyond the five costs about 1.5 slices.
