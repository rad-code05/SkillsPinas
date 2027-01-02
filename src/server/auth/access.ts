// Who may open a role's pages, decided from plain facts (no Clerk, no database),
// so the rules are unit-tested on their own. The database repeats the staff rules
// in RLS (app.is_admin(), app.is_helpdesk()): this check is for the page, RLS is for the data.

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

/** Roles that sign in with an authenticator app only (CLAUDE.md, Stack: Sign-in): the staff. */
export const AUTHENTICATOR_ONLY: readonly AppRole[] = ["admin", "helpdesk"];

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
    // (docs/decisions.md, 2026-12-09).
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
