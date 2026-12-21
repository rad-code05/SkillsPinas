# Roadmap to the MVP (approved 2026-12-16)

The plan the user approved in session 11. The phase table in [CLAUDE.md](../CLAUDE.md#roadmap-approved-2026-12-08-mvp-plan-2026-12-16) is the short version; this file holds the scope changes and the dates. Dates are a forecast, not a promise: about 1.5 slices per working day. Days off (user, 2026-12-16): only 24, 25, 30 and 31 December and 1 January.

**MVP / presentation: 29 January 2027** (earlier if possible). The complete package (all roles, AI included) follows around mid-March 2027, before the Surigao pilot.

## Scope changes

### Officials
- After an election (every 3 years) the **admin replaces a captain or mayor at once**: one action ends the old official's term and adds the new one in one transaction (story 2.4, **moved to February**, after the MVP: no barangay election falls before 29 January; decided 2026-12-16). The old official is **never deleted**: their row gets an end date, for the audit trail (decided 2026-12-16).
- The admin edits the **kagawads** on a barangay page, and the **vice mayor and councilors** on the mayor page.
- Kagawads, the vice mayor and councilors are **page content, not accounts**: they don't sign in and approve nothing.
- The **captain** approves or returns workers and updates the barangay's projects.
- **Representative approvers** (new, 2026-12-16): up to 2 per barangay, invited by the admin (the captain is emailed), approve or return workers like the captain. Built in Phase 3, before the MVP. Proposed rules, settled at the Phase 3 kickoff: authenticator-only sign-in, no page editing, no inviting, access ends with the captain's term; role name open.

### New roles
| Role | Scope | Does | When |
|---|---|---|---|
| Mayor's office editor (`city_editor`) | one city | updates the mayor page; the admin can do it on their behalf | after the MVP (moved 2026-12-16 to make room for representative approvers) |
| Helpdesk | all cities | edits barangay and mayor pages | last phase, after the pilot |

The **mayor page and its editor** moved from Phase 7 to before the MVP (session 11), then **out of the MVP to February** (2026-12-16, user: the cut that pays for representative approvers). The mayor's own sign-in, city desk and oversight stay in Phase 7.

### Officials' photos
- Shown only with the official's **consent** (recorded with the photo).
- Location data (EXIF) stripped and the image resized on upload.
- Public on the barangay and mayor pages.

### Workers
- A worker is registered under **one barangay in one city** only: a database rule on the worker profile (Phase 3).

### New public pages
- **About, Privacy, Terms, Tour**, each built in the phase that first needs it. Privacy and Terms must be live before the first public sign-up that collects personal data.

## Timeline

| Dates | Work | Slices (approx.) |
|---|---|---|
| Dec 16 | Phase 1 done: slices 1.6.0 (#39) and 1.6.1 (#40), demo and **sign-off 2026-12-16** | 2 |
| Dec 16 | Phase 2 kickoff (CLAUDE.md rule 7a), held early right after the Phase 1 sign-off | — |
| Dec 17 | Story 2.0 (canvas pass, #49) and story 2.1 done: slices 2.1.0 (#50) and 2.1.1 (#51); on plan (3 slices that day) | 3 |
| Dec 23 | Connect skillspinas.com (GoDaddy DNS → Vercel) and set up Resend with the domain verified for sending; the site stays on the Clerk development instance and `skillspinas-dev` | — |
| Dec 17 – Jan 6 | Phase 2: captain and officials (canvas pass 2.0 from Dec 16) | 12–13 (forecast about 16 on Dec 21: story 2.2 took 6–7 slices against 4; still ends by Jan 6 at 1.5 a day, with about one slice to spare) |
| Jan 6, at the Phase 2 demo | **Re-forecast** from the measured pace (slices per working day, slices per story against the estimate) for Phases 3, 4 and 5a; bring a cut forward if the MVP no longer fits. The Jan 15 cut decision stays | — |
| Jan 7–19 | Phase 3: worker and representative approvers | 13–15 |
| Jan 20–26 | Phase 4: public discovery, then go-live readiness | 7–8 |
| Mid-January, once about 80% of the MVP works | **Go-live readiness** story (about a day): Clerk production instance and its DNS records (and the session token's `email` claim, as on the development instance: `docs/setup/accounts.md`), production Supabase project with the migrations, Supabase trusts the production Clerk domain, admins created again, Vercel production variables | 1 |
| Around Jan 22 | Paid plans: Vercel Pro and Clerk's paid plan (2-step on the production instance), if everything works | — |
| Jan 26–28 | 5a: resident finds and contacts a worker | 5–6 |
| Jan 28–29 | Demo readiness. **MVP / presentation: Jan 29, 2027** | — |
| Feb – Mar | Story 2.4 (replace officials after an election) and 4m (mayor page and editor), then the remaining phases (5b, 5c, 6 AI, 7 mayor and oversight, 8 pilot readiness) | ~46 |
| After the pilot | Helpdesk | — |

### Phase 2 stories (detailed in [phases/phase-2.md](phases/phase-2.md))
1. 2.1 Admin invites a captain.
2. 2.2 Captain joins (code, proof of office, 2-step).
3. 2.3 Admin checks the documents and activates the barangay, or returns it with a reason (one admin gate, then setup; decided 2026-12-16).
4. 2.5 Captain sets up the barangay page (kagawads, projects, photos with consent).

Story 2.4 (admin replaces officials after an election) moved to February (decided 2026-12-16).

### What the presentation shows
Every MVP flow works for real on skillspinas.com (decided 2026-12-16). Screens not built yet are shown from the clickable canvas **Tour**, never as demo shells in the app (no throwaway pages, no sample data posing as real).

### If the date moves earlier
Cut in this order (2026-12-16): first the mayor's office editor (4m: **cut on 2026-12-16** for the representative approvers), then 5a's find and contact (5a without the map first is recommended, not yet decided). Never cut: captain and worker registration, resident sign-up, the home page. **Changed 2026-12-17 (user): no real use before the presentation.** The 29 January demo runs on test data only: 2 test cities in Bukidnon, each with a test mayor and a test barangay, test captains, workers with test skills and test documents (see `docs/open-questions.md`). Test people have invented names marked "-Test"; the test mayors are names on the test cities, not accounts. SMS is built but email stays the active option. Real use and go-live come after the presentation; the paid Clerk plan and go-live readiness move with them.
