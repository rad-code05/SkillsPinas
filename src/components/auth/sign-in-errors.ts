// Clerk error codes → our own message keys (AdminLogin.errors.*). Raw Clerk text
// is never shown: it is English only and can say more than we want to.

export type SignInErrorKey =
  | "emailFormat"
  | "passwordRequired"
  | "codeFormat"
  | "backupCodeFormat"
  | "wrongCredentials"
  | "wrongCode"
  | "wrongBackupCode"
  | "tooManyAttempts"
  | "mustConfirm"
  | "notAllowed"
  | "copyFailed"
  | "generic";

const BY_CODE: Record<string, SignInErrorKey> = {
  // One message for "no such account" and "wrong password": don't reveal which emails exist.
  form_identifier_not_found: "wrongCredentials",
  form_password_incorrect: "wrongCredentials",
  form_password_or_identifier_incorrect: "wrongCredentials",
  strategy_for_user_invalid: "wrongCredentials",
  form_code_incorrect: "wrongCode",
  verification_failed: "wrongCode",
  verification_expired: "wrongCode",
  too_many_requests: "tooManyAttempts",
  user_locked: "tooManyAttempts",
  verification_attempts_exceeded: "tooManyAttempts",
};

/** Works on Clerk's error shape ({ errors: [{ code }] }) and on anything else. */
export function signInErrorKey(error: unknown): SignInErrorKey {
  const errors = (error as { errors?: unknown } | null | undefined)?.errors;
  if (Array.isArray(errors)) {
    for (const item of errors) {
      const code = (item as { code?: unknown } | null)?.code;
      if (typeof code === "string" && code in BY_CODE) return BY_CODE[code];
    }
  }
  return "generic";
}

export const SIX_DIGITS = /^\d{6}$/;

// Backup codes: Clerk issues 8 lowercase letters and digits (checked in e2e,
// 2026-12-11). Spaces from a file or paper are dropped and the case folded, so a
// code typed in capitals still works. A light check only; Clerk is the real gate.
export function normalizeBackupCode(input: string): string {
  return input.replace(/\s+/g, "").toLowerCase();
}
export const BACKUP_CODE = /^[A-Za-z0-9-]{4,32}$/;
// Light check before calling Clerk; Clerk and the account list are the real gate.
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
