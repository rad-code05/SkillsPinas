// getCurrentUser() and requireRole(): the only way pages learn who is signed in.
// Built from small dependencies so tests can use fakes; the real ones (Clerk,
// Supabase, Next redirects) are wired in ./index.ts.

import { AUTHENTICATOR_ONLY, decideAccess, isApplicant, type AccountFacts, type ApplicationStatus } from "./access";
import type { AppRole, CurrentUser } from "./types";
import type { UserDirectory } from "@/server/users/directory";

/** A finished sign-in. Pending sessions (2-step not set up yet) count as signed out. */
export type SignedInSession = {
  externalId: string;
  sessionId: string;
  secondFactorAgeMinutes: number | null;
  getToken: () => Promise<string | null>;
};

export type AuthDeps = {
  readSession(): Promise<SignedInSession | null>;
  /** Like readSession, but a pending session (2-step not set up yet) counts too. */
  readSessionIncludingPending(): Promise<SignedInSession | null>;
  readAccount(externalId: string): Promise<AccountFacts>;
  endSession(sessionId: string): Promise<void>;
  directoryFor(session: SignedInSession): UserDirectory;
  /** The signed-in person's own captain application (RLS: own row, 2-step only), or null. */
  readOwnApplication(session: SignedInSession, userId: string): Promise<{ status: ApplicationStatus } | null>;
  /** Sends the browser to the role's sign-in page (an applicant's: the general one); never returns. */
  redirectToLogin(role: AppRole | "applicant", reason?: "not-allowed"): Promise<never>;
  /** Our user id and a reason only: never names, emails or tokens. */
  logDenied(entry: { userId: string | null; role: AppRole | "applicant"; reason: string }): void;
};

/**
 * Where this browser's sign-in stands: none; pending (a task such as "set up
 * 2-step" left); unverified (signed in, but no second factor in this session, e.g.
 * right after setting up the authenticator); verified (a 2-step sign-in).
 */
export type SessionState = "none" | "pending" | "unverified" | "verified";

/** Before a pending session sets up 2-step on the general sign-in page (captains). */
export type ApplicantAccountCheck = "allowed" | "needs-invite" | "refused" | "signed-out";

export type Applicant = CurrentUser & { applicationStatus: Exclude<ApplicationStatus, "activated"> };

export function createAuth(deps: AuthDeps) {
  async function getCurrentUser(): Promise<CurrentUser | null> {
    const session = await deps.readSession();
    if (!session) return null;
    const user = await deps.directoryFor(session).findByExternalId("clerk", session.externalId);
    if (!user || user.status !== "active") return null;
    return { id: user.id, displayName: user.displayName, roles: user.roles };
  }

  async function requireRole(role: AppRole): Promise<CurrentUser> {
    const session = await deps.readSession();
    if (!session) return deps.redirectToLogin(role);

    const user = await deps.directoryFor(session).findByExternalId("clerk", session.externalId);
    // Role, status and 2-step first (no API call); the account facts come from the
    // sign-in provider (an API call), so only for authenticator-only roles that passed that.
    const noAccountRules: AccountFacts = { authenticatorOn: true, hasPhoneNumber: false };
    let decision = user
      ? decideAccess(role, user, session, noAccountRules)
      : ({ allowed: false, reason: "unknown-user" } as const);
    if (user && decision.allowed && AUTHENTICATOR_ONLY.includes(role)) {
      decision = decideAccess(role, user, session, await deps.readAccount(session.externalId));
    }

    if (!decision.allowed) {
      deps.logDenied({ userId: user?.id ?? null, role, reason: decision.reason });
      // Sign out so a half-allowed session can't be reused elsewhere, then explain.
      await deps.endSession(session.sessionId);
      return deps.redirectToLogin(role, "not-allowed");
    }
    return { id: user!.id, displayName: user!.displayName, roles: user!.roles };
  }

  /**
   * Before a pending session sets up 2-step on a role's sign-in page: may this
   * account have the role at all? If not, the session ends here, so the page
   * doesn't walk a non-admin through authenticator setup. A convenience, not a
   * security boundary (the browser decides to call it): requireRole() and RLS
   * remain the gate.
   */
  async function mayHaveRole(role: AppRole): Promise<boolean> {
    const session = await deps.readSessionIncludingPending();
    if (!session) return false;
    const user = await deps.directoryFor(session).findByExternalId("clerk", session.externalId);
    if (user?.status === "active" && user.roles.includes(role)) return true;
    // Under RLS a disabled user reads as no user at all, hence "unknown-or-disabled".
    deps.logDenied({ userId: user?.id ?? null, role, reason: user ? "missing-role" : "unknown-or-disabled-user" });
    try {
      await deps.endSession(session.sessionId);
    } catch {
      // Still refused: the browser signs out too. Logged so a Clerk problem shows up.
      deps.logDenied({ userId: user?.id ?? null, role, reason: "end-session-failed" });
    }
    return false;
  }

  /** The signed-in captain applicant (story 2.2), or null for anyone else. */
  async function getApplicant(): Promise<Applicant | null> {
    const session = await deps.readSession();
    if (!session) return null;
    const user = await deps.directoryFor(session).findByExternalId("clerk", session.externalId);
    if (!user) return null;
    // No role and 2-step first: the account check below is a call to the sign-in provider.
    if (user.roles.length > 0 || session.secondFactorAgeMinutes === null) return null;
    const application = await deps.readOwnApplication(session, user.id);
    if (!application) return null;
    const account = await deps.readAccount(session.externalId);
    if (!isApplicant(user, session, application, account)) return null;
    return { id: user.id, displayName: user.displayName, roles: user.roles, applicationStatus: application.status };
  }

  async function sessionState(): Promise<SessionState> {
    const active = await deps.readSession();
    if (active) return active.secondFactorAgeMinutes === null ? "unverified" : "verified";
    return (await deps.readSessionIncludingPending()) ? "pending" : "none";
  }

  /**
   * The general sign-in page, before a pending session sets up 2-step: an account
   * that claimed a captain invite (our user, no role) goes on; an account with no
   * user of ours is one whose claim never ran (the join's browser closed between
   * the sign-up and the claim), so it is asked for its invite code; anyone else
   * (an admin, a disabled user) is refused and signed out here, like mayHaveRole().
   * Under RLS a disabled user reads as no user: its claim is then refused as taken.
   * A convenience before setup, not the gate: getApplicant() and RLS are.
   */
  async function checkApplicantAccount(): Promise<ApplicantAccountCheck> {
    const session = await deps.readSessionIncludingPending();
    if (!session) return "signed-out";
    const user = await deps.directoryFor(session).findByExternalId("clerk", session.externalId);
    if (!user) return "needs-invite";
    // No role: an applicant. Captain only: an activated captain (slice 2.3.2).
    if (user.status === "active" && (user.roles.length === 0 || isOnlyCaptain(user.roles))) return "allowed";
    deps.logDenied({ userId: user.id, role: "applicant", reason: user.status === "active" ? "has-role" : "disabled" });
    try {
      await deps.endSession(session.sessionId);
    } catch {
      deps.logDenied({ userId: user.id, role: "applicant", reason: "end-session-failed" });
    }
    return "refused";
  }

  /**
   * The captain applicant's own pages (My application): signed out (or 2-step not
   * finished) → the general sign-in; signed in as anyone else → signed out there,
   * with "not allowed". Never returns for them.
   */
  async function requireApplicant(): Promise<Applicant> {
    const applicant = await getApplicant();
    if (applicant) return applicant;
    const session = await deps.readSession();
    if (!session || session.secondFactorAgeMinutes === null) return deps.redirectToLogin("applicant");
    const user = await deps.directoryFor(session).findByExternalId("clerk", session.externalId);
    deps.logDenied({ userId: user?.id ?? null, role: "applicant", reason: "not-an-applicant" });
    try {
      await deps.endSession(session.sessionId);
    } catch {
      // Clerk unreachable: still sent away; the sign-in page signs the browser out too.
      deps.logDenied({ userId: user?.id ?? null, role: "applicant", reason: "end-session-failed" });
    }
    return deps.redirectToLogin("applicant", "not-allowed");
  }

  /**
   * The signed-in captain (an activated application, slice 2.3.2), or null: the captain
   * role, 2-step, authenticator only. Unlike requireRole() it never signs out.
   */
  async function getCaptain(): Promise<CurrentUser | null> {
    const session = await deps.readSession();
    if (!session) return null;
    const user = await deps.directoryFor(session).findByExternalId("clerk", session.externalId);
    if (!user || !user.roles.includes("captain") || session.secondFactorAgeMinutes === null) return null;
    const decision = decideAccess("captain", user, session, await deps.readAccount(session.externalId));
    return decision.allowed ? { id: user.id, displayName: user.displayName, roles: user.roles } : null;
  }

  /**
   * The captain's own pages (My application): a captain applicant or an activated
   * captain. Anyone else as requireApplicant(): to the general sign-in, signed out
   * if signed in as someone else. A captain refused by the rules (e.g. a phone number
   * on the account) goes through requireRole(), which logs, signs out and explains.
   */
  async function requireApplicantOrCaptain(): Promise<{ kind: "applicant"; applicant: Applicant } | { kind: "captain"; captain: CurrentUser }> {
    const applicant = await getApplicant();
    if (applicant) return { kind: "applicant", applicant };
    const session = await deps.readSession();
    if (session) {
      const user = await deps.directoryFor(session).findByExternalId("clerk", session.externalId);
      if (user?.roles.includes("captain")) {
        // Signed in but 2-step not done in this session: back to the sign-in, as an
        // applicant would be, not signed out as "not allowed".
        if (session.secondFactorAgeMinutes === null) return deps.redirectToLogin("captain");
        return { kind: "captain", captain: await requireRole("captain") };
      }
    }
    return { kind: "applicant", applicant: await requireApplicant() };
  }

  return {
    getCurrentUser,
    requireRole,
    mayHaveRole,
    getApplicant,
    getCaptain,
    sessionState,
    checkApplicantAccount,
    requireApplicant,
    requireApplicantOrCaptain,
  };
}

/** Holds the captain role and nothing else (an activated captain at the general sign-in). */
function isOnlyCaptain(roles: readonly AppRole[]): boolean {
  return roles.length === 1 && roles[0] === "captain";
}
