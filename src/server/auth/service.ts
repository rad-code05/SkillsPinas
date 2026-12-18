// getCurrentUser() and requireRole(): the only way pages learn who is signed in.
// Built from small dependencies so tests can use fakes; the real ones (Clerk,
// Supabase, Next redirects) are wired in ./index.ts.

import { decideAccess, isApplicant, type AccountFacts, type ApplicationStatus } from "./access";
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
  /** The application of this user (by our user id). */
  readOwnApplication(session: SignedInSession, userId: string): Promise<{ status: ApplicationStatus } | null>;
  /** Sends the browser to the role's sign-in page; never returns. */
  redirectToLogin(role: AppRole, reason?: "not-allowed"): Promise<never>;
  /** Our user id and a reason only: never names, emails or tokens. */
  logDenied(entry: { userId: string | null; role: AppRole; reason: string }): void;
};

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
    // sign-in provider (an API call), so only for admins who passed that.
    const noAccountRules: AccountFacts = { authenticatorOn: true, hasPhoneNumber: false };
    let decision = user
      ? decideAccess(role, user, session, noAccountRules)
      : ({ allowed: false, reason: "unknown-user" } as const);
    if (user && decision.allowed && role === "admin") {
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
  async function getApplicant(): Promise<(CurrentUser & { applicationStatus: Exclude<ApplicationStatus, "activated"> }) | null> {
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

  return { getCurrentUser, requireRole, mayHaveRole, getApplicant };
}
