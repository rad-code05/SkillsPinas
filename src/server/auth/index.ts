import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { createUserDb, type Db } from "@/server/db/supabase";
import { supabaseDirectory } from "@/server/users/directory";
import {
  createClerkSignUpTicket,
  deleteClerkUser,
  endClerkSession,
  readClerkAccount,
  readClerkPrimaryEmail,
  readClerkSession,
  readClerkSessionIncludingPending,
} from "./clerk";
import { createAuth } from "./service";

export type { CurrentUser, AppRole } from "./types";
export type { Applicant, ApplicantAccountCheck, SessionState } from "./service";

// Admins have their own sign-in; captain applicants (story 2.2) and captains use the
// general one (slice 2.2.3). Other roles get theirs in later phases.
const LOGIN_PATH = { admin: "/admin/login", captain: "/sign-in", applicant: "/sign-in" } as const;

export const { getCurrentUser, requireRole, mayHaveRole, getApplicant, sessionState, checkApplicantAccount, requireApplicant } = createAuth({
  readSession: readClerkSession,
  readSessionIncludingPending: readClerkSessionIncludingPending,
  readAccount: readClerkAccount,
  endSession: endClerkSession,
  directoryFor: (session) => supabaseDirectory(createUserDb(session.getToken)),
  async readOwnApplication(session, userId) {
    // By user id: RLS also lets an admin read every application.
    const { data, error } = await createUserDb(session.getToken)
      .from("captain_applications")
      .select("status")
      .eq("user_id", userId)
      .limit(2);
    if (error) throw new Error(`captain application read failed (${error.code})`);
    // Open ones are unique per person.
    const open = data.find((row) => row.status !== "rejected") ?? data[0];
    return open ?? null;
  },
  async redirectToLogin(role, reason) {
    if (!(role in LOGIN_PATH)) throw new Error(`No sign-in page for role ${role} yet`);
    const locale = await getLocale();
    return redirect({ href: { pathname: LOGIN_PATH[role as keyof typeof LOGIN_PATH], query: reason ? { reason } : {} }, locale });
  },
  logDenied(entry) {
    console.warn("auth: access denied", entry);
  },
});

/**
 * A Supabase client that acts as the signed-in person (their Clerk session token),
 * for services whose rules live in the database. Call after requireRole(); null
 * when nobody is signed in. Never the secret key.
 */
export async function currentUserDb(): Promise<Db | null> {
  const session = await readClerkSession();
  return session ? createUserDb(session.getToken) : null;
}

/** A sign-up ticket for the captain join (story 2.2): the browser signs up with it. */
export const issueSignUpTicket = createClerkSignUpTicket;

/**
 * The account of this request right after its sign-up (its session may still be
 * pending: 2-step not set up yet), for the join's claim only: its email as the
 * sign-in provider verified it, a database client acting as it, and a way to delete
 * this very account (never another: the id comes from the session, not the browser).
 */
export async function newAccountSession(): Promise<{ email: string | null; db: Db; deleteAccount: () => Promise<void> } | null> {
  const session = await readClerkSessionIncludingPending();
  if (!session) return null;
  return {
    email: await readClerkPrimaryEmail(session.externalId),
    db: createUserDb(session.getToken),
    deleteAccount: () => deleteClerkUser(session.externalId),
  };
}
