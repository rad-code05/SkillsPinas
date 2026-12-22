// The password reset's decisions about Clerk's answers (RecoverFlow: the admin's
// and the captain's reset). Pure, so every branch is unit-tested.
//
// The page must not reveal which emails have an account. Clerk answers that would
// say something about the account (none, locked, no password) look like success:
// the code step follows ("If … has an account, we sent it a code")
// with no reset behind it, and any code is then "wrong or expired". A locked
// account is one of them on purpose: saying "locked" would confirm the account.
// Every other answer says nothing about the account and stops with its message:
// rate limits ("wait and try again"), bot protection, no answer at all (offline,
// Clerk down), and codes we don't know yet. Better someone sees "something went
// wrong" than waits for an email that will never come.

import { signInError, type SignInError, type SignInErrorKey } from "./sign-in-errors";

export type RecoverStart = { kind: "ok" } | { kind: "noAttempt" } | { kind: "stop"; error: SignInError };

// Clerk error codes that depend on whether (and how) the account exists.
const REVEALS_ACCOUNT = new Set([
  "form_identifier_not_found",
  "form_password_or_identifier_incorrect", // "Strict" user enumeration protection
  "user_locked",
  "strategy_for_user_invalid",
  "not_allowed_access",
]);

function clerkCodes(error: unknown): string[] {
  const errors = (error as { errors?: unknown }).errors;
  if (!Array.isArray(errors)) return [];
  return errors.map((e) => (e as { code?: unknown }).code).filter((c): c is string => typeof c === "string");
}

export function recoverStart(clerkError: unknown): RecoverStart {
  if (!clerkError) return { kind: "ok" };
  if (clerkCodes(clerkError).some((code) => REVEALS_ACCOUNT.has(code))) return { kind: "noAttempt" };
  return { kind: "stop", error: signInError(clerkError) };
}

/**
 * A Clerk error that ends the attempt on the reset's 2-step step. The new password
 * is NOT saved then: Clerk applies it only when the second factor is accepted (the
 * old one stays valid; checked through Clerk's API in 2.2.6's e2e). Locked: stay and
 * say so, with the time it ends (the login would only say it after another try).
 * Anything else (the attempt ran out): start the reset again from the email.
 */
export function afterSecondFactorEnded(key: SignInErrorKey): "stay" | "restart" {
  return key === "locked" || key === "lockedNoExpiry" ? "stay" : "restart";
}
