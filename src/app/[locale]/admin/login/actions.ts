"use server";

import { mayHaveRole } from "@/server/auth";
import { rememberAdminSession } from "@/server/auth/admin-marker";

/**
 * Called by the admin sign-in before 2-step setup: may the signed-in (still
 * pending) account be an admin? A thin wrapper; the rule lives in src/server/auth.
 */
export async function checkAdminAccount(): Promise<boolean> {
  return mayHaveRole("admin");
}

/**
 * Called by the admin sign-in just before it leaves the login: lets a later visit
 * tell an ended session from a first visit ("Please sign in again"). Sets only a
 * no-data marker cookie in the caller's own browser, so it needs no session check.
 */
export async function afterAdminSignIn(): Promise<void> {
  await rememberAdminSession();
}
