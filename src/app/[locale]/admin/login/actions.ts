"use server";

import { mayHaveRole } from "@/server/auth";

/**
 * Called by the admin sign-in before 2-step setup: may the signed-in (still
 * pending) account be an admin? A thin wrapper; the rule lives in src/server/auth.
 */
export async function checkAdminAccount(): Promise<boolean> {
  return mayHaveRole("admin");
}
