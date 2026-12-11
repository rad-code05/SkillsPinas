// The only server file that talks to Clerk (CLAUDE.md "Sign-in is swappable").
// Moving to another sign-in provider means rewriting this file and the client
// screens under src/components/auth/, nothing else.

import { auth, clerkClient } from "@clerk/nextjs/server";
import { secondFactorAge, type AccountFacts } from "./access";
import type { SignedInSession } from "./service";

export async function readClerkSession(): Promise<SignedInSession | null> {
  // Default: a pending session (a task such as "set up 2-step" left) is signed out.
  const session = await auth();
  if (!session.isAuthenticated || !session.userId || !session.sessionId) return null;
  return {
    externalId: session.userId,
    sessionId: session.sessionId,
    secondFactorAgeMinutes: secondFactorAge(session.sessionClaims?.fva),
    getToken: () => session.getToken(),
  };
}

/**
 * Also a pending session (signed in, a task such as "set up 2-step" left): only
 * to check who it is before that task, never to open a page.
 */
export async function readClerkSessionIncludingPending(): Promise<SignedInSession | null> {
  const session = await auth({ treatPendingAsSignedOut: false });
  if (!session.isAuthenticated || !session.userId || !session.sessionId) return null;
  return {
    externalId: session.userId,
    sessionId: session.sessionId,
    secondFactorAgeMinutes: secondFactorAge(session.sessionClaims?.fva),
    getToken: () => session.getToken(),
  };
}

export async function readClerkAccount(externalId: string): Promise<AccountFacts> {
  const client = await clerkClient();
  const user = await client.users.getUser(externalId);
  return { authenticatorOn: user.totpEnabled, hasPhoneNumber: user.phoneNumbers.length > 0 };
}

export async function endClerkSession(sessionId: string): Promise<void> {
  const client = await clerkClient();
  await client.sessions.revokeSession(sessionId);
}
