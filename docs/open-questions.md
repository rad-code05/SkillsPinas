# Open questions

Questions waiting for the user, most blocking first where it matters. Remove a question when it is decided, and record the answer in the PR's `changes/<branch>.md` file.

- TypeScript 6.1+/7: remove the Dependabot `typescript` ignore rule and upgrade when typescript-eslint's peer range allows it (tracking issue typescript-eslint#10940).
- Around 2026-12-29: make the repo private, remove the CodeQL workflow **and remove "Analyze (JavaScript/TypeScript)" from the required checks on `main`** (or merges block), and decide on GitHub Pro (branch protection on private repos stops working on the free plan, and so do **environment secrets**: GitHub ignores them in a private repo on Free, so `db-deploy.yml`, which reads its Supabase secrets from the `dev-database` environment, would stop deploying migrations; checked in GitHub docs 2026-12-17). Plan (user, 2026-12-17): upgrade to Pro **the same day, just before** making the repo private, never earlier (while public, Free already has unlimited minutes, branch protection and environment secrets; Pro's minutes reset monthly). Still open: the date, ~2026-12-29 to prepare the 29 January presentation, or just before the pilot (Phase 8). Pro ($4/month) keeps both; it includes 3,000 Actions minutes a month, so measure billed minutes in the first private week and trim CI if needed. gitleaks-action already has `pull-requests: read` for private repos.
- Clerk's SMS price to Philippine numbers (unpublished): ask Clerk before launch.
- Map tile provider (hosted service or self-hosted tiles).
- Per-PR check matrix: recommended 2 phones (360, 430) + desktop in English per PR; full 8 phones × 3 languages nightly and before release.
- SMS-fraud protection beyond rate limits: recommended CAPTCHA before sending SMS and +63 numbers only.
- **Urgent (real use starts late January):** Data Privacy Act / NPC registration and a Data Protection Officer: the user checks with a lawyer in December, before any real captain or worker data is collected (captains upload proof of office, workers documents). Not contacted yet (2026-12-16).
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
- Admin first password: `admin:create` sets a password that the person who ran it also knows. Since slice 1.5.0 the new admin can replace it with "Forgot?"; still open: make that a required step after the first sign-in (canvas change), or accept the risk? Raised in story 1.3's review.
- Clerk's password minimum (15) is instance-wide: residents and workers get it too. Revisit in Phase 3 with the lockout and inactivity settings.
- Sign-in hero vs canvas (story 1.3 design check): the full logo mark, drawn skyline and first-sign-in kicker/intro aren't in the app yet, and the console is a placeholder rather than the canvas "done" step. Recommended: a small follow-up story before Phase 2's captain sign-in reuses the shell.
- Pending sessions and "read own" RLS: `app.current_user_id()` ignores `sts`, so a password-only pending session can read the user's own rows (fine for `users`/`user_roles` today; the slice 1.4.2 refusal check relies on it). Decide before Phase 3 whether personal-data tables (address, phone, ID documents) also require `app.session_active()`. Recommended: yes. Raised in slice 1.4.2's review.
