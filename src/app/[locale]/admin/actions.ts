"use server";

import { forgetAdminSession } from "@/server/auth/admin-marker";

/** Called by the console's Sign out button just before signing out. A thin wrapper. */
export async function beforeAdminSignOut(): Promise<void> {
  await forgetAdminSession();
}
