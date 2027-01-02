// getCurrentUser() and requireRole(): the only way pages learn who is signed in.
// Built from small dependencies so tests can use fakes; the real ones (Clerk,
// Supabase, Next redirects) are wired in ./index.ts.

import { AUTHENTICATOR_ONLY, decideAccess, type AccountFacts } from "./access";
import { staffHome } from "./return-path";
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
  /** Sends the browser to the role's sign-in page; never returns. */
  redirectToLogin(role: AppRole, reason?: "not-allowed"): Promise<never>;
  /** Sends a signed-in staff member to their own home (staffHome); never returns. */
  redirectToHome(home: "/admin" | "/helpdesk"): Promise<never>;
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

  /**
   * The signed-in person if they hold one of `roles` (the first they hold is the one
   * checked), else a redirect: to the sign-in when signed out; to their own home when
   * they are active staff with another role (slice P.2.0: a helpdesk member on an
   * admin page); otherwise signed out with "not allowed".
   */
  async function requireRole(roles: AppRole | readonly AppRole[]): Promise<CurrentUser> {
    const asked: readonly AppRole[] = typeof roles === "string" ? [roles] : roles;
    const session = await deps.readSession();
    if (!session) return deps.redirectToLogin(asked[0]);

    const user = await deps.directoryFor(session).findByExternalId("clerk", session.externalId);
    const role = asked.find((r) => user?.roles.includes(r)) ?? asked[0];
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
      const home = decision.reason === "missing-role" && user ? staffHome(user.roles) : null;
      if (home) return deps.redirectToHome(home);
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
  async function mayHaveRole(roles: AppRole | readonly AppRole[]): Promise<boolean> {
    const asked: readonly AppRole[] = typeof roles === "string" ? [roles] : roles;
    const role = asked[0];
    const session = await deps.readSessionIncludingPending();
    if (!session) return false;
    const user = await deps.directoryFor(session).findByExternalId("clerk", session.externalId);
    if (user?.status === "active" && asked.some((r) => user.roles.includes(r))) return true;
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

  return { getCurrentUser, requireRole, mayHaveRole };
}
