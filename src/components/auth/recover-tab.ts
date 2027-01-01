// The recovery pages' tabs, named in the address (`?tab=authenticator`), and which
// texts each page uses. Pure, so the sign-in (a client component) can link to a tab
// without loading the tabs.

export type RecoverTab = "password" | "authenticator";

/** The `tab` value in the address ("Forgot password" is the default, with none). */
export const RECOVER_TAB_PARAM = "tab";

export function recoverTabFrom(value: string | string[] | undefined): RecoverTab {
  return value === "authenticator" ? "authenticator" : "password";
}

/**
 * The recovery pages: the admin's for now; the general sign-in's (archived in slice
 * P.1.0) comes back in P.3.
 */
export type RecoverPath = "/admin/recover";
export type RecoverHref = { pathname: RecoverPath; query: Record<string, string> };

/** Each recovery page's message group, and its sign-in's group. */
export type RecoverTexts = "AdminRecover";
export const LOGIN_TEXTS = { AdminRecover: "AdminLogin" } as const satisfies Record<RecoverTexts, string>;
