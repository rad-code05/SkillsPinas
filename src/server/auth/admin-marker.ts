// The "this browser had an admin session" marker (return-path.ts), set and
// cleared on purpose by the sign-in and the Sign out button through Server Actions.

import { cookies } from "next/headers";
import { ADMIN_MARKER, ADMIN_MARKER_CLEAR, ADMIN_MARKER_COOKIE } from "./return-path";

/** The sign-in finished: if this session ends, the login will say "Please sign in again". */
export async function rememberAdminSession(): Promise<void> {
  (await cookies()).set(ADMIN_MARKER, "1", ADMIN_MARKER_COOKIE);
}

/**
 * A sign-out on purpose: forget the session, so the login doesn't say "Please sign
 * in again". Done before signing out, because the page Clerk then shows may come
 * from the browser's memory (Cache Components) without a request to clear it on.
 */
export async function forgetAdminSession(): Promise<void> {
  (await cookies()).set(ADMIN_MARKER, "", ADMIN_MARKER_CLEAR);
}
