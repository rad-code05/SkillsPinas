// Who may open a role's pages, decided from plain facts (no Clerk, no database),
// so the rules are unit-tested on their own. The database repeats the admin rule
// in RLS (app.is_admin()): this check is for the page, RLS is for the data.

import type { AppRole } from "./types";

export type SessionFacts = {
  /** Minutes since the second factor was verified; null = never in this session. */
  secondFactorAgeMinutes: number | null;
};

export type AccountFacts = {
  authenticatorOn: boolean;
  /** Any phone number on the account: SMS codes need one, so admins have none. */
  hasPhoneNumber: boolean;
};

export type AccessDecision =
  | { allowed: true }
  | { allowed: false; reason: "missing-role" | "disabled" | "no-second-factor" | "sms-not-allowed" | "no-authenticator" };

/** Roles that sign in with an authenticator app only (CLAUDE.md, Stack: Sign-in). */
export const AUTHENTICATOR_ONLY: readonly AppRole[] = ["admin", "captain", "mayor"];

export function decideAccess(
  role: AppRole,
  user: { status: "active" | "disabled"; roles: readonly AppRole[] },
  session: SessionFacts,
  account: AccountFacts,
): AccessDecision {
  if (user.status !== "active") return { allowed: false, reason: "disabled" };
  if (!user.roles.includes(role)) return { allowed: false, reason: "missing-role" };
  // Every account uses 2-step sign-in (CLAUDE.md); a session without a verified
  // second factor never opens a role's pages.
  if (session.secondFactorAgeMinutes === null) return { allowed: false, reason: "no-second-factor" };

  if (AUTHENTICATOR_ONLY.includes(role)) {
    // Authenticator only (accounts that approve people: CLAUDE.md). Clerk tokens don't
    // say which factor was used, so the account itself must make SMS impossible
    // (docs/decisions.md, 2026-12-09; captains from slice 2.3.2).
    if (account.hasPhoneNumber) return { allowed: false, reason: "sms-not-allowed" };
    if (!account.authenticatorOn) return { allowed: false, reason: "no-authenticator" };
  }
  return { allowed: true };
}

/** Clerk's `fva` claim: [first factor age, second factor age], -1 = never. */
export function secondFactorAge(fva: unknown): number | null {
  if (!Array.isArray(fva) || typeof fva[1] !== "number" || !Number.isFinite(fva[1])) return null;
  return fva[1] >= 0 ? fva[1] : null;
}

export type ApplicationStatus = "unfinished" | "awaiting_check" | "returned" | "rejected" | "activated";

/**
 * A captain applicant (story 2.2): signed in with 2-step, an active user with no
 * role yet (an admin or captain is never an applicant) and an application that
 * isn't activated. Like an admin, an applicant uses the authenticator only: an
 * authenticator on the account and no phone number, so no SMS code (#45).
 * Applicants reach only the join and its waiting, returned and rejected screens;
 * requireRole() refuses them everywhere else (they hold no role).
 */
export function isApplicant(
  user: { status: "active" | "disabled"; roles: readonly AppRole[] },
  session: SessionFacts,
  application: { status: ApplicationStatus } | null,
  account: AccountFacts,
): application is { status: Exclude<ApplicationStatus, "activated"> } {
  return (
    account.authenticatorOn &&
    !account.hasPhoneNumber &&
    user.status === "active" &&
    user.roles.length === 0 &&
    session.secondFactorAgeMinutes !== null &&
    application !== null &&
    application.status !== "activated"
  );
}
