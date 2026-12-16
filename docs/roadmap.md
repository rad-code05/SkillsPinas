# Roadmap to the MVP (approved 2026-12-16)

The plan the user approved in session 11. The phase table in [CLAUDE.md](../CLAUDE.md#roadmap-approved-2026-12-08-mvp-plan-2026-12-16) is the short version; this file holds the scope changes and the dates. Dates are a forecast, not a promise: about 1.5 slices per working day, before the user's days off are subtracted (dates to be confirmed).

**MVP / presentation: 29 January 2027** (earlier if possible). The complete package (all roles, AI included) follows around mid-March 2027, before the Surigao pilot.

## Scope changes

### Officials
- After an election (every 3 years) the **admin replaces a captain or mayor at once**: one action ends the old official's term and adds the new one in one transaction (Phase 2, story 2.4). The old official is **never deleted**: their row gets an end date, for the audit trail (decided 2026-12-16).
- The admin edits the **kagawads** on a barangay page, and the **vice mayor and councilors** on the mayor page.
- Kagawads, the vice mayor and councilors are **page content, not accounts**: they don't sign in and approve nothing.
- The **captain** approves or returns workers and updates the barangay's projects.

### New roles
| Role | Scope | Does | When |
|---|---|---|---|
| Mayor's office editor (`city_editor`) | one city | updates the mayor page; the admin can do it on their behalf | before the MVP (after Phase 4) |
| Helpdesk | all cities | edits barangay and mayor pages | last phase, after the pilot |

The **mayor page and its editor move from Phase 7 to before the MVP**. The mayor's own sign-in, city desk and oversight stay in Phase 7.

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
| Dec 17–21 | Finish Phase 1: slices 1.6.0 (done, #39) and 1.6.1, demo and sign-off | 2 |
| Dec 21 | Phase 2 kickoff (CLAUDE.md rule 7a) | — |
| Dec 23 | Connect skillspinas.com (GoDaddy DNS → Vercel) and set up Resend with the domain verified for sending; the site stays on the Clerk development instance and `skillspinas-dev` | — |
| Dec 22 – Jan 6 | Phase 2: captain and officials | ~11 |
| Jan 7–14 | Phase 3: worker | ~9 |
| Jan 15–20 | Phase 4: public discovery | ~5 |
| Mid-January, once about 80% of the MVP works | **Go-live readiness** story (about a day): Clerk production instance and its DNS records, production Supabase project with the migrations, Supabase trusts the production Clerk domain, admins created again, Vercel production variables | 1 |
| Around Jan 22 | Paid plans: Vercel Pro and Clerk's paid plan (2-step on the production instance), if everything works | — |
| Jan 20–22 | Mayor page and mayor's office editor | ~4 |
| Jan 25–27 | 5a: resident finds and contacts a worker | ~5 |
| Jan 28–29 | Demo readiness. **MVP / presentation: Jan 29, 2027** | — |
| Feb – Mar | Remaining phases (5b, 5c, 6 AI, 7 mayor and oversight, 8 pilot readiness) | ~40 |
| After the pilot | Helpdesk | — |

### Phase 2 stories (to detail at the kickoff)
1. 2.1 Admin invites a captain.
2. 2.2 Captain joins (code, proof of office, 2-step).
3. 2.3 Admin activates the barangay or returns it with a reason.
4. 2.4 Admin replaces officials after an election.
5. 2.5 Captain sets up the barangay page (kagawads, projects, photos with consent).

### What the presentation shows
Every MVP flow works for real on skillspinas.com (decided 2026-12-16). Screens not built yet are shown from the clickable canvas **Tour**, never as demo shells in the app (no throwaway pages, no sample data posing as real).

### If the date moves earlier
Cut in this order (2026-12-16): first the mayor's office editor (4m), then 5a's find and contact. Never cut: captain and worker registration, resident sign-up, the home page. Real use with 1 city and 2 barangays starts in the last week of January, so go-live readiness and the paid Clerk plan are due by about 22 January.
