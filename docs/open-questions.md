# Open questions

Questions waiting for the user, most blocking first where it matters. Remove a question when it is decided, and record the answer in the PR's `changes/<branch>.md` file.

- The user's days off until 29 January, to adjust the timeline (Phase 2 spans Christmas and New Year).
- TypeScript 6.1+/7: remove the Dependabot `typescript` ignore rule and upgrade when typescript-eslint's peer range allows it (tracking issue typescript-eslint#10940).
- Around 2026-12-29: make the repo private, remove the CodeQL workflow **and remove "Analyze (JavaScript/TypeScript)" from the required checks on `main`** (or merges block), and decide on GitHub Pro (branch protection on private repos stops working on the free plan). gitleaks-action already has `pull-requests: read` for private repos.
- Clerk's SMS price to Philippine numbers (unpublished): ask Clerk before launch.
- Map tile provider (hosted service or self-hosted tiles).
- Per-PR check matrix: recommended 2 phones (360, 430) + desktop in English per PR; full 8 phones × 3 languages nightly and before release.
- SMS-fraud protection beyond rate limits: recommended CAPTCHA before sending SMS and +63 numbers only.
- **Urgent (real use starts late January):** Data Privacy Act / NPC registration and a Data Protection Officer: the user checks with a lawyer in December, before any real captain or worker data is collected (captains upload proof of office, workers documents).
- Who checks the Tagalog and Bisaya translations (native speakers)?
- Admin first password: `admin:create` sets a password that the person who ran it also knows. Since slice 1.5.0 the new admin can replace it with "Forgot?"; still open: make that a required step after the first sign-in (canvas change), or accept the risk? Raised in story 1.3's review.
- Clerk's password minimum (15) is instance-wide: residents and workers get it too. Revisit in Phase 3 with the lockout and inactivity settings.
- Sign-in hero vs canvas (story 1.3 design check): the full logo mark, drawn skyline and first-sign-in kicker/intro aren't in the app yet, and the console is a placeholder rather than the canvas "done" step. Recommended: a small follow-up story before Phase 2's captain sign-in reuses the shell.
- Pending sessions and "read own" RLS: `app.current_user_id()` ignores `sts`, so a password-only pending session can read the user's own rows (fine for `users`/`user_roles` today; the slice 1.4.2 refusal check relies on it). Decide before Phase 3 whether personal-data tables (address, phone, ID documents) also require `app.session_active()`. Recommended: yes. Raised in slice 1.4.2's review.
