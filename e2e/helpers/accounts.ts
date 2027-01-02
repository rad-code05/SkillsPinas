// Throwaway accounts for e2e tests: Clerk development instance (Test mode, so no
// real email is sent) + the LOCAL Supabase stack. Never the hosted database.

import { randomBytes } from "node:crypto";
import { createClerkClient } from "@clerk/backend";
import { createClient } from "@supabase/supabase-js";
import { checkClerkInstance, clerkAdminPort, createAdmin, dbAdminPort } from "../../src/server/auth/admin-bootstrap";

type LocalStack = { url: string; secretKey: string };

let stack: LocalStack | undefined;

/** The local Supabase stack's URL and secret key (well-known local values). */
export function localStack(): LocalStack {
  if (stack) return stack;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) {
    throw new Error("e2e tests need NEXT_PUBLIC_SUPABASE_URL to point at the local Supabase stack (npx supabase start).");
  }
  // Set by playwright.config.ts (from `supabase status`) or by CI.
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) throw new Error("SUPABASE_SECRET_KEY (local stack) is missing; is the local stack running?");
  stack = { url, secretKey };
  return stack;
}

function clerkSecret(): string {
  const key = process.env.CLERK_SECRET_KEY;
  checkClerkInstance(key, false); // development instance only
  return key!;
}

function ports() {
  const { url, secretKey } = localStack();
  return { clerk: clerkAdminPort(clerkSecret()), db: dbAdminPort(url, secretKey) };
}

export type TestAccount = { email: string; password: string; name: string; userId: string; externalId: string };

/** "+clerk_test" addresses accept the fixed code 424242 and get no real email. */
function testEmail(kind: string) {
  return `e2e-${kind}-${randomBytes(4).toString("hex")}+clerk_test@example.com`;
}

export async function createTestAdmin(): Promise<TestAccount> {
  const account = { email: testEmail("admin"), password: `E2e-${randomBytes(12).toString("base64url")}`, name: "E2E Admin" };
  const ids = await createAdmin(account, ports());
  return { ...account, ...ids };
}

/** A helpdesk member (slice P.2.0), made like an admin: authenticator only, no phone. */
export async function createTestHelpdesk(): Promise<TestAccount> {
  const account = { email: testEmail("helpdesk"), password: `E2e-${randomBytes(12).toString("base64url")}`, name: "E2E Helpdesk" };
  const ids = await createAdmin({ ...account, role: "helpdesk" }, ports());
  return { ...account, ...ids };
}

/** A signed-up user (role `user`, no staff role), for "a non-admin token fails". */
export async function createTestUser(): Promise<TestAccount> {
  const clerk = createClerkClient({ secretKey: clerkSecret() });
  const account = { email: testEmail("user"), password: `E2e-${randomBytes(12).toString("base64url")}`, name: "E2E User" };
  const user = await clerk.users.createUser({ emailAddress: [account.email], password: account.password, firstName: account.name });
  const { url, secretKey } = localStack();
  const db = createClient(url, secretKey, { auth: { persistSession: false } });
  let userId = "";
  try {
    const row = await db.from("users").insert({ display_name: account.name }).select("id").single();
    if (row.error) throw row.error;
    userId = row.data.id;
    const identity = await db.from("user_identities").insert({ provider: "clerk", external_id: user.id, user_id: userId });
    if (identity.error) throw identity.error;
    const role = await db.from("user_roles").insert({ user_id: userId, role: "user" });
    if (role.error) throw role.error;
  } catch (error) {
    // Leave nothing behind: the test never gets this account to clean up.
    await Promise.allSettled([clerk.users.deleteUser(user.id), userId ? ports().db.deleteUser(userId) : Promise.resolve()]);
    throw error;
  }
  return { ...account, userId, externalId: user.id };
}

/** Removes both halves even if one is already gone. */
export async function deleteTestAccount(account: TestAccount | undefined): Promise<void> {
  if (!account) return;
  const { clerk, db } = ports();
  const results = await Promise.allSettled([db.deleteUser(account.userId), clerk.deleteUser(account.externalId)]);
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw (failed as PromiseRejectedResult).reason;
}

// "resident" and "captain": accounts from runs before slices P.1.1 and P.1.0 that may
// still be in the shared Clerk development instance.
const LEFTOVER = /^e2e-(admin|helpdesk|user|resident|captain)-[0-9a-f]{8}\+clerk_test@example\.com$/;

/**
 * Deletes e2e accounts older than an hour that an interrupted run left in the
 * Clerk development instance (and their local rows). Never touches other users.
 */
export async function deleteLeftoverTestAccounts(): Promise<number> {
  const clerk = createClerkClient({ secretKey: clerkSecret() });
  const { url, secretKey } = localStack();
  const db = createClient(url, secretKey, { auth: { persistSession: false } });
  const anHourAgo = Date.now() - 60 * 60 * 1000;
  const list = await clerk.users.getUserList({ query: "+clerk_test@example.com", limit: 100 });
  const leftovers = list.data.filter(
    (user) => user.createdAt < anHourAgo && user.emailAddresses.length > 0 && user.emailAddresses.every((e) => LEFTOVER.test(e.emailAddress)),
  );
  for (const user of leftovers) {
    const identity = await db.from("user_identities").select("user_id").eq("provider", "clerk").eq("external_id", user.id).maybeSingle();
    if (identity.data) await db.from("users").delete().eq("id", identity.data.user_id);
    await clerk.users.deleteUser(user.id);
  }
  return leftovers.length;
}

/** A real Clerk session token for a user, made through the Backend API (dev instances only). */
export async function backendSessionToken(externalId: string): Promise<string> {
  const clerk = createClerkClient({ secretKey: clerkSecret() });
  const session = await clerk.sessions.createSession({ userId: externalId });
  const token = await clerk.sessions.getToken(session.id);
  return token.jwt;
}

/** Locks the account as too many failed sign-ins would (the instance's lockout duration applies). */
export async function lockTestAccount(account: TestAccount): Promise<void> {
  const clerk = createClerkClient({ secretKey: clerkSecret() });
  await clerk.users.lockUser(account.externalId);
}

/** Whether Clerk accepts this password for the account now (a reset applies a new one only when its sign-in completes). */
export async function passwordIsValid(externalId: string, password: string): Promise<boolean> {
  const clerk = createClerkClient({ secretKey: clerkSecret() });
  return clerk.users.verifyPassword({ userId: externalId, password }).then(
    () => true,
    () => false,
  );
}

/** How many active sessions the account has (a reset with "sign out other devices" leaves one). */
export async function activeSessionCount(externalId: string): Promise<number> {
  const clerk = createClerkClient({ secretKey: clerkSecret() });
  const { data } = await clerk.sessions.getSessionList({ userId: externalId, status: "active" });
  return data.length;
}

/** Ends every active session of the account, as an expired session would end (the server sees the same). */
export async function endTestSessions(account: TestAccount): Promise<void> {
  const clerk = createClerkClient({ secretKey: clerkSecret() });
  const { data } = await clerk.sessions.getSessionList({ userId: account.externalId, status: "active" });
  await Promise.all(data.map((s) => clerk.sessions.revokeSession(s.id)));
}

/**
 * What another admin does in the Clerk dashboard (docs/runbooks/admin-2fa-reset.md):
 * removes the authenticator. With no other second factor, Clerk also deletes the
 * backup codes and turns 2-step off, so the next sign-in sets it up again.
 */
export async function removeTestAuthenticator(account: Pick<TestAccount, "externalId">): Promise<void> {
  const clerk = createClerkClient({ secretKey: clerkSecret() });
  await clerk.users.deleteUserTOTP(account.externalId);
}

/** Takes the admin role away in the local database, as an admin who left would lose it. */
export async function removeTestAdminRole(account: TestAccount): Promise<void> {
  const { url, secretKey } = localStack();
  const db = createClient(url, secretKey, { auth: { persistSession: false } });
  const { error } = await db.from("user_roles").delete().eq("user_id", account.userId).eq("role", "admin");
  if (error) throw error;
}
