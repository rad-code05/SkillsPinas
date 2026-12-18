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

/**
 * A Clerk invitation ticket for a captain's sign-up (story 2.2): no Clerk email
 * (ours carries the code), valid one day. Only the ticket leaves this function;
 * the browser signs up with it and the password goes straight to Clerk.
 * ignoreExisting: an earlier, unused invitation for the email doesn't block a new one.
 */
export async function createClerkSignUpTicket(email: string): Promise<string | null> {
  const client = await clerkClient();
  const invitation = await client.invitations.createInvitation({
    emailAddress: email,
    notify: false,
    expiresInDays: 1,
    ignoreExisting: true,
  });
  if (!invitation.url) return null;
  // The url is Clerk's accept endpoint (…/v1/tickets/accept?ticket=…), seen 2026-12-18;
  // the docs' __clerk_ticket is the same token on the redirect after that endpoint.
  const params = new URL(invitation.url).searchParams;
  return params.get("ticket") ?? params.get("__clerk_ticket");
}

/** The account's primary email as Clerk has it (verified by the ticket), or null. */
export async function readClerkPrimaryEmail(externalId: string): Promise<string | null> {
  const client = await clerkClient();
  const user = await client.users.getUser(externalId);
  return user.emailAddresses.find((address) => address.id === user.primaryEmailAddressId)?.emailAddress ?? null;
}

export async function deleteClerkUser(externalId: string): Promise<void> {
  const client = await clerkClient();
  await client.users.deleteUser(externalId);
}

export async function endClerkSession(sessionId: string): Promise<void> {
  const client = await clerkClient();
  await client.sessions.revokeSession(sessionId);
}
