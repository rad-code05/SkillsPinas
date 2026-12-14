// Password rules for accounts that sign in with a password (admins today). Pure, so
// the server (admin:create) and the browser's "new password" step can use it.
//
// Clerk is the real gate: its dashboard (User & authentication → Password →
// "Update password requirements") sets the minimum length and rejects passwords
// found in data breaches. This copy must match it, so a too-short password gets
// our translated message before the request instead of Clerk's refusal after it.
// Checked 2026-12-14: minimum 15, "Reject compromised passwords" on, no strength
// or character rules (docs/phases/phase-1.md).

export const PASSWORD_MIN_LENGTH = 15;
// Clerk's own upper limit: 72 bytes (bcrypt), not characters; longer is refused there.
export const PASSWORD_MAX_BYTES = 72;

export function passwordLongEnough(password: string): boolean {
  return password.length >= PASSWORD_MIN_LENGTH;
}

/** Over Clerk's byte limit (an accented letter or emoji takes 2–4 bytes). */
export function passwordTooLong(password: string): boolean {
  return new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES;
}
