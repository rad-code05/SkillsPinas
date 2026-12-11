import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { createUserDb } from "@/server/db/supabase";
import { supabaseDirectory } from "@/server/users/directory";
import { endClerkSession, readClerkAccount, readClerkSession, readClerkSessionIncludingPending } from "./clerk";
import { createAuth } from "./service";

export type { CurrentUser, AppRole } from "./types";

// Only admins sign in so far (Phase 1); other roles get their pages in later phases.
const LOGIN_PATH = { admin: "/admin/login" } as const;

export const { getCurrentUser, requireRole, mayHaveRole } = createAuth({
  readSession: readClerkSession,
  readSessionIncludingPending: readClerkSessionIncludingPending,
  readAccount: readClerkAccount,
  endSession: endClerkSession,
  directoryFor: (session) => supabaseDirectory(createUserDb(session.getToken)),
  async redirectToLogin(role, reason) {
    if (role !== "admin") throw new Error(`No sign-in page for role ${role} yet`);
    const locale = await getLocale();
    return redirect({ href: { pathname: LOGIN_PATH[role], query: reason ? { reason } : {} }, locale });
  },
  logDenied(entry) {
    console.warn("auth: access denied", entry);
  },
});
