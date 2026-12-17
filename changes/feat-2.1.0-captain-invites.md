## Changelog
- feat: admins can invite a barangay captain: `captain_invites` table and the admin-only functions that create an invite and mark it sent (slice 2.1.0, story 2.1).

## Decisions
- 2026-12-17: Invite codes are 10 characters from a 32-letter alphabet without look-alikes (no I, O, 0, 1), made in the database with `gen_random_bytes`, returned once and stored only as SHA-256; `code_hash` is left out of every grant. Reason: about 10^15 codes, so with 2.2's per-IP limits guessing is hopeless, and nobody (admins included) can read a hash through the API.
- 2026-12-17: Invites are written only through `security definer` functions that check `app.is_admin()`; signed-in users have no insert, update or delete on the table. Reason: one place for the one-open-invite and has-a-captain rules, no Supabase secret key in the app.
- 2026-12-17: "Expired" is stored lazily: an open invite past its date is marked expired when a new invite is made for its barangay; the app shows it as expired from `expires_at` before that. Reason: no scheduled job needed for 2.1.
