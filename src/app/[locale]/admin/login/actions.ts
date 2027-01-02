"use server";

import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getCurrentUser, mayHaveRole } from "@/server/auth";
import { rememberAdminSession } from "@/server/auth/admin-marker";
import { safeReturnPath, signInDestination } from "@/server/auth/return-path";

/**
 * Called by the staff sign-in before 2-step setup: may the signed-in (still
 * pending) account be an admin or a helpdesk member? A thin wrapper; the rule
 * lives in src/server/auth.
 */
export async function checkAdminAccount(): Promise<boolean> {
  return mayHaveRole(["admin", "helpdesk"]);
}

/**
 * Called by the staff sign-in just before it leaves the login: lets a later visit
 * tell an ended session from a first visit ("Please sign in again"), and answers
 * where to go: the page asked for if this person's roles open it, else their home
 * (slice P.2.0). The locale is bound by the page (getLocale() fails in a Server
 * Action, docs/gotchas.md); the page asked for comes from the browser, so it is
 * checked again here.
 */
export async function afterAdminSignIn(locale: string, back: string | null): Promise<string> {
  const lang = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  // Sets only a no-data marker cookie in the caller's own browser.
  await rememberAdminSession().catch(() => undefined);
  const user = await getCurrentUser();
  return signInDestination(user?.roles ?? [], safeReturnPath(back, lang), lang);
}
