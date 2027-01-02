import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { createUserDb, type Db } from "@/server/db/supabase";
import { supabaseDirectory } from "@/server/users/directory";
import { endClerkSession, readClerkAccount, readClerkSession, readClerkSessionIncludingPending } from "./clerk";
import { createAuth } from "./service";

export type { CurrentUser, AppRole } from "./types";

// Staff (admin and, since slice P.2.0, helpdesk) sign in at the admin login; workers
// and users get the general sign-in in P.3.
const LOGIN_PATH = { admin: "/admin/login", helpdesk: "/admin/login" } as const;

export const { getCurrentUser, requireRole, mayHaveRole } = createAuth({
  readSession: readClerkSession,
  readSessionIncludingPending: readClerkSessionIncludingPending,
  readAccount: readClerkAccount,
  endSession: endClerkSession,
  directoryFor: (session) => supabaseDirectory(createUserDb(session.getToken)),
  async redirectToLogin(role, reason) {
    if (!(role in LOGIN_PATH)) throw new Error(`No sign-in page for role ${role} yet`);
    const locale = await getLocale();
    return redirect({ href: { pathname: LOGIN_PATH[role as keyof typeof LOGIN_PATH], query: reason ? { reason } : {} }, locale });
  },
  async redirectToHome(home) {
    const locale = await getLocale();
    return redirect({ href: home, locale });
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
