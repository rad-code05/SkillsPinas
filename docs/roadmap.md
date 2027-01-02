# Roadmap: soft launch on 19 January 2027 (pivot, approved 2026-12-31)

The short version of [phases/phase-pivot.md](phases/phase-pivot.md) (sections 3, 12 and 13 hold the detail); the phase table in [CLAUDE.md](../CLAUDE.md) is shorter still. Dates are a forecast from the measured pace (about 1.1 slices a working day, 17–30 December), not a promise. Days off: none until 19 January (user, 2026-12-31).

**What changed (2026-12-31):** SkillsPinas no longer runs through barangay captains or mayors. Workers sign up, upload a barangay clearance and a valid ID, and the **SkillsPinas helpdesk** verifies them. Users find the nearest verified workers by skill, distance and rating, message them in the app and review them. The old captain product is kept in the `archive/barangay-v1` tag; its roadmap (MVP on 29 January, Phases 1–9) is in git history.

## Dates

| Date | What |
|---|---|
| **19 January 2027** | **Soft launch**: closed, test data, a few consenting testers with SAMPLE documents only |
| **29 January 2027** | The presentation: the soft-launch product plus what lands after the 19th |
| After the lawyer's answers | Public launch (real IDs, Privacy and Terms in their final form) |

## Timeline

| Dates | Work | Slices |
|---|---|---|
| 31 Dec – 1 Jan | Plan, canvas update, plan PR (#75); P.1.0 (#86) and P.1.1 (#87) merged 1 January | 3 |
| 1–2 Jan | P.1.2 docs for the new product (closes #76) | 1 |
| **4 Jan** | Domain and Resend for production ([setup/domain-and-email.md](setup/domain-and-email.md)); Clerk production instance after the domain (at the latest in P.10) | — |
| 2–7 Jan | P.2 helpdesk accounts (#77); P.2.0 merged 2 January (#89) | 3 |
| 7–10 Jan | P.3 worker sign-up and documents (#78) | 3 |
| 10–13 Jan | P.4 helpdesk verification (#79); **12 Jan: cut decision** | 3 |
| 13–15 Jan | P.5 centre points, public profiles, home and worker home (#80); P.6 user sign-up and search (#81) | 3 + 2 |
| 15–17 Jan | P.7 messages (#82); P.8 reviews and moderation (#83) | 2 + 2 |
| 17–18 Jan | P.9 admin editing and Reports (#84, if not cut); P.10 soft-launch readiness (#85) | 3 + 1 |

**Capacity:** on 2 January, after P.2.0, **21 slices are left** against about 17.6 of room (3–18 January at 1.1 a day): short by 3 to 4. (The plan started at 24; P.2 became 3 slices.) The user chose the full scope; the cut decision is on 12 January.

## Cut order (decided on 12 January; each step saves about a slice)

Copied from [phase-pivot.md](phases/phase-pivot.md) section 13; change both together.

1. Reports: the audit log list with filters only; counts and charts after the launch.
2. Admin editing: worker profile, status and helpdesk accounts only; the rest by migration or the dashboard's read-only view meanwhile.
3. Message reports: block only; reports after the launch.
4. Public City and Barangay pages: as today minus officials' sign-in wording; top workers there after the launch.
5. Suspend: admin only (one button, no helpdesk UI).
6. Otherwise: move the soft launch to about 24 January.

## After the soft launch

**First: P.16 job posts, quotes and bookings** ([phases/phase-jobs.md](phases/phase-jobs.md); user, 2027-01-02). 6 slices from about 20 January; the first four (post, jobs nearby, quotes, accept and book) show the whole flow on the 29th. 20–28 January has room for about 10 slices if no days are taken off, shared with the slices cut on 12 January and fixes from testers. If the soft launch slips, the presentation shows part of it from the canvas.

Then P.11 admin AI, reports and exports; P.12 user AI; P.13 subscriptions and payments; P.14 SMS and mobile sign-up; P.15 Android and iOS. Also after: the Notifications screen (emails at launch) and public-page content editing (barangay and mayor pages, officials, projects).

## What a demo shows

Every built flow works for real on the live site. Screens not built yet are shown from the clickable design canvas, never as demo shells in the app (no throwaway pages, no sample data posing as real; decided 2026-12-16, kept for the pivot).
