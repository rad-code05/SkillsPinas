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
  | "rateLimited"
  | "locked"
  | "lockedNoExpiry"
  | "sessionExpired"
  | "mustConfirm"
  | "notAllowed"
  | "copyFailed"
  | "generic";

/** A message key plus what its text needs: when a lockout ends, how long to wait. */
export type SignInError = { key: SignInErrorKey; lockedUntil?: number; waitSeconds?: number };

const BY_CODE: Record<string, SignInErrorKey> = {
  // One message for "no such account" and "wrong password": don't reveal which emails exist.
  form_identifier_not_found: "wrongCredentials",
  form_password_incorrect: "wrongCredentials",
  form_password_or_identifier_incorrect: "wrongCredentials",
  strategy_for_user_invalid: "wrongCredentials",
  form_code_incorrect: "wrongCode",
  verification_failed: "wrongCode",
  // The sign-in attempt itself ran out of time: start again from the password.
  verification_expired: "sessionExpired",
  too_many_requests: "tooManyAttempts",
  user_locked: "lockedNoExpiry",
  verification_attempts_exceeded: "tooManyAttempts",
};

type ClerkErrorItem = { code?: unknown; meta?: { lockoutExpiresInSeconds?: unknown } };

const wholeSeconds = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.ceil(value) : undefined;

/**
 * Works on Clerk's error shape ({ errors: [{ code, meta }], retryAfter }) and on
 * anything else. `now` is the moment Clerk answered, for the lockout's end time.
 */
export function signInError(error: unknown, now: number = Date.now()): SignInError {
  const errors = (error as { errors?: unknown } | null | undefined)?.errors;
  if (!Array.isArray(errors)) return { key: "generic" };
  for (const item of errors as ClerkErrorItem[]) {
    const code = item?.code;
    if (typeof code !== "string" || !(code in BY_CODE)) continue;
    if (code === "user_locked") {
      // Undefined when the lockout has no end ("until unlocked" in Clerk).
      const seconds = wholeSeconds(item.meta?.lockoutExpiresInSeconds);
      return seconds ? { key: "locked", lockedUntil: now + seconds * 1000 } : { key: "lockedNoExpiry" };
    }
    if (code === "too_many_requests") {
      // From Clerk's Retry-After header; without it, the general "wait a few minutes".
      const seconds = wholeSeconds((error as { retryAfter?: unknown }).retryAfter);
      return seconds ? { key: "rateLimited", waitSeconds: seconds } : { key: "tooManyAttempts" };
    }
    return { key: BY_CODE[code] };
  }
  return { key: "generic" };
}

export type SignInStep = "signin" | "totp" | "email" | "setup" | "backup";

/**
 * What an error means on the step it happened: which message, and whether the
 * sign-in attempt is dead so the admin starts again from the password.
 */
export function errorOnStep(key: SignInErrorKey, step: SignInStep): { key: SignInErrorKey; restart: boolean } {
  if (key === "sessionExpired") {
    // The emailed code ran out: a new one can be sent from this step.
    if (step === "email") return { key: "wrongCode", restart: false };
    // Signed in already (2-step setup, backup codes): no attempt to restart.
    if (step === "setup" || step === "backup") return { key: "generic", restart: false };
    return { key, restart: true };
  }
  // Locked while entering a code: that attempt can't finish, start over when unlocked.
  if ((key === "locked" || key === "lockedNoExpiry") && (step === "totp" || step === "email")) return { key, restart: true };
  return { key, restart: false };
}

export function signInErrorKey(error: unknown): SignInErrorKey {
  return signInError(error).key;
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
