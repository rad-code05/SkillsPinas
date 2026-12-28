## Changelog
- chore: Supabase CLI 3.5.0 → 3.7.0 (package.json and the db-deploy workflow's pin); it no longer pulls in `jose`, `eciesjs` and their `@noble`/`@ecies` dependencies. Generated database types unchanged.

## Decisions
- 2026-12-28: Upgrade to 3.7.0, not 3.8.0: 3.8.0 (22 December, 21:48 UTC) is under 7 days old today; it goes in the next CLI bump (docs/follow-ups.md).
- 2026-12-28: The domain and email setup moves from 23 December to 4 January 2027 (user); the follow-ups that wait on it move with it.
