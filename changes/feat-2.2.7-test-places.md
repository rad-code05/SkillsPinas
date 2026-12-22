## Changelog
- feat: test places for demos and tests: Bukidnon (real PSGC code) with the invented municipality "Bagong Pag-asa-Test" and barangay "Masagana-Test" (fake 99-prefixed codes, `is_test`), shown to admins with a "Test" label.
- ci: the Playwright report is uploaded after every e2e run that wasn't cancelled (it was only after a failure), so a flaky test's first-attempt trace can be read.

## Decisions
- 2026-12-22: Test places are real PSGC provinces with invented municipalities and barangays: codes starting with 99 (no PSGC code does, regions run 01-19) and `is_test` on `cities` and `barangays`; a province counts as test while all its places are. Public pages (Phase 4) leave `is_test` places out; the admin sees them labelled. None of Bukidnon's 464 real barangays are loaded. Removed at go-live by a migration (steps in docs/data/places.md). Reason: the user wants test data told apart at a glance, and to try 2.3's check-and-activate with a test captain before the Phase 2 demo (user, 2026-12-22; issue #62).
- 2026-12-22: The unfiltered admin barangay list counts the test barangay (336 = 335 Surigao del Norte + 1): it is the admin's whole list; pgTAP counts updated.
- 2026-12-22: The Playwright report is uploaded on every run that wasn't cancelled, not only on failure: a flaky test (`admin-barangays.spec.ts:61`, PR #63) left nothing to diagnose. Cost: one artifact per run, kept 7 days.
