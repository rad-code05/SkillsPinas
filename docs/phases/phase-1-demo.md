# Phase 1 demo — script and sign-off

**When:** after slice 1.6.1 (#15) merges. **Where:** production, https://skills-pinas.vercel.app (public; same build as the last preview). **Who:** the user, with one of the two real admin accounts (authenticator app on the phone). **Time:** about 20 minutes.

The criteria check (every acceptance criterion of #7–#15 and #22, with its evidence) was done on 2026-12-16 and reviewed by the user; the issues' checkboxes are ticked, with a "Changed:" line under each criterion met with a change.

## Desktop (laptop browser, 1280 px or wider)

1. **Signed out.** Open https://skills-pinas.vercel.app/en/admin/barangays. Expect: the admin login (the console is closed to visitors).
2. **Sign in.** Work email + password → *Continue* → 6-digit code from the authenticator app → *Sign in*. Expect: back on **Barangays** (the page you asked for), not the console home.
3. **List.** Expect "Showing 1–50 of 335 barangays", a table (barangay, city/municipality, province), the PSA source line, pages 1–7.
4. **Paging.** *Next* → "Showing 51–100". The address shows `?page=2`.
5. **Filter.** Province: *Surigao del Norte* → City: *City of Surigao*. Expect "Showing 1–50 of 54 barangays in City of Surigao", applied at once, both in the address.
6. **Search.** Type `osmena` (no ñ) → *Search*. Expect Osmeña found. Then type `Lahug` → Enter. Expect "No barangays match “Lahug”." with *Clear filters*.
7. **Bookmark.** Copy the address of a filtered view, open it in a new tab: the same view.
8. **Languages.** Switch to **TL**, then **CEB**: the same view, translated; the filters and page are kept.
9. **Sign out.** *Sign out* → login page. The browser's Back button doesn't show the list.
10. **Backup code (optional).** Sign in again, choose *Use a backup code instead* with one saved code. That code is now used up: cross it off.

## Phone (your own phone, any browser)

11. Repeat 1–3 and 5–6 on the phone. Expect: admin bar in three rows (logo / languages + Sign out / Barangays), cards instead of the table, "Page X of 7", nothing scrolls sideways.

## Security, shown by Claude

12. **CSP and headers:** `curl -sI https://skills-pinas.vercel.app/en` shows `Content-Security-Policy`, `Cross-Origin-Opener-Policy`, no `NEXT_LOCALE` cookie.
13. **ZAP report:** the last baseline scan of a preview (Actions → ZAP → artifact), 0 warnings beyond the accepted list in `.zap/rules.tsv`.
14. **Database rule:** a non-admin can't call the list (pgTAP test in CI; e2e "an admin who lost the role is signed out").
15. **Error state:** the `db-errors` e2e run in CI (list error card and console error page, each with *Try again*).

## Sign-off

- [x] Steps 1–11 work as described (user, 2026-12-16, desktop and phone).
- [x] Criteria check reviewed (user, 2026-12-16): all 70 criteria met (52 as written, 18 with a recorded change, each with a "Changed:" line in its issue); boxes ticked in #7–#15 and #22. Gaps found on the way: [docs/follow-ups.md](../follow-ups.md) "Phase 1 criteria check".
- [x] Phase 1 signed off on **2026-12-16** (user). Shown by Claude the same day: steps 12–15 (production headers, ZAP on PR #40's preview FAIL 0 / WARN 0, pgTAP 129/129 and e2e 185 passed in main CI for `80eb00e`). Then the Phase 2 kickoff ([phase-2.md](phase-2.md)).
