# Open questions

Questions waiting for the user, most blocking first where it matters. Remove a question when it is decided, and record the answer in the PR's `changes/<branch>.md` file.

- TypeScript 6.1+/7: remove the Dependabot `typescript` ignore rule and upgrade when typescript-eslint's peer range allows it (tracking issue typescript-eslint#10940).
- **Repo private (decided 2026-12-17: just before the pilot, Phase 8):** that day, upgrade to GitHub Pro first, then make the repo private, remove the CodeQL workflow **and remove "Analyze (JavaScript/TypeScript)" from the required checks on `main`** (or merges block). Free on a private repo loses branch protection and **environment secrets** (`db-deploy.yml` reads its Supabase secrets from the `dev-database` environment), so Pro is needed. Pro includes 3,000 Actions minutes a month; measured 2026-12-17: a CI run bills about 23 minutes and we run about 55 a week, plus ZAP (about 160 minutes a week), so about 5,500-6,000 a month: trim CI before going private (e.g. e2e once per PR, ZAP on `main` only), then measure the first private week. gitleaks-action already has `pull-requests: read` for private repos. Open only as a to-do for Phase 8.
- Clerk's SMS price to Philippine numbers (unpublished): ask Clerk before launch.
- Map tile provider (hosted service or self-hosted tiles). Decided at the 5a kickoff (owner set 2026-12-19).
- Per-PR check matrix: recommended 2 phones (360, 430) + desktop in English per PR; full 8 phones × 3 languages nightly and before release. Decided at the Phase 3 kickoff (owner set 2026-12-19).
- SMS-fraud protection beyond rate limits: recommended CAPTCHA before sending SMS and +63 numbers only.
- **Before real use (after the 29 January presentation; changed 2026-12-17: the demo uses test data only, so no real personal data is collected before then):** Data Privacy Act / NPC registration and a Data Protection Officer: the user checks with a lawyer in December, before any real captain or worker data is collected (captains upload proof of office, workers documents). Not contacted yet; the user contacts the lawyer in the second week of January (user, 2026-12-17). The real-use test in the last week of January waits if the answers aren't in by then (Claude raises it).
  - **Who to look for:** a Philippine lawyer or firm doing data privacy work (search "data privacy compliance Philippines" or "DPO services Philippines"); some offer "DPO as a service" for startups, often cheaper than a retainer. National Privacy Commission: https://privacy.gov.ph
  - **What to ask, in one meeting:**
    1. Must we **register with the NPC** before late January? We collect government IDs (captains; no selfie, oath and proclamation optional), later workers' documents and residents' phone numbers. The thresholds (number of people, sensitive information) are for the lawyer to confirm.
    2. Who can be our **Data Protection Officer** as a small startup: the founder, or an outside service?
    3. What must the **Privacy Notice and Terms** say? They go live before the first public sign-up.
    4. Is recorded **consent** (who, when, uploaded by whom) enough to show **officials' photos** on public pages?
    5. How long may we **keep proof of office** (oath, proclamation, ID) after checking it? Our proposal: delete 30 days after activation or return.
    6. What do the **friendly captains** need to sign for the late-January real use?
    7. Do we need **processing agreements** with Vercel, Supabase (Singapore), Clerk and Resend? Data leaves the Philippines.
  - One-page brief for the lawyer: written 2026-12-16 as a private page (link in the Phase 2 kickoff PR); no real captain documents are collected before the answer, except the consented real-use test (decided 2026-12-16).
- **Next cut if we slip** (recommended 2026-12-16: 5a without the map, find by skill and barangay, contact by phone). **Decide on 2027-01-15**, two weeks before the presentation (user, 2026-12-17), from where the plan stands then. Claude still says at once when a slice runs over.
- **Mayor's proof of office:** the mayor join (Join `role=mayor`) still asks for a "Government ID with selfie". Apply the captains' rule (ID, no selfie; office confirmed with DILG) to mayors too? Recommended: yes, decided at the mayor's kickoff (Phase 7).
- **Representative approvers (Phase 3 kickoff):** role name, and the proposed rules (authenticator-only, no page editing, no inviting, access ends with the captain's term).
- Admin first password: `admin:create` sets a password that the person who ran it also knows. Since slice 1.5.0 the new admin can replace it with "Forgot?"; still open: make that a required step after the first sign-in (canvas change), or accept the risk? Raised in story 1.3's review. Decided in the canvas pass after 2.3 (owner set 2026-12-19).
- Clerk's password minimum (15) is instance-wide: residents and workers get it too. Revisit in Phase 3 with the lockout and inactivity settings.
- **SMS in 5a (2026-12-17: built, not switched on):** residents sign up with email (active option); SMS sign-up and 2-step stay ready behind `SmsSender` for tests and trials. Decide at the 5a kickoff which provider adapter (Clerk SMS or a PH gateway) and when to turn it on.
