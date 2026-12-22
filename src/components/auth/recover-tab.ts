// The recovery pages' tabs, named in the address (`?tab=authenticator`), and which
// texts each page uses. Pure, so the sign-in (a client component) can link to a tab
// without loading the tabs.

export type RecoverTab = "password" | "authenticator";

/** The `tab` value in the address ("Forgot password" is the default, with none). */
export const RECOVER_TAB_PARAM = "tab";

export function recoverTabFrom(value: string | string[] | undefined): RecoverTab {
  return value === "authenticator" ? "authenticator" : "password";
}

/** The two recovery pages: the admin's and the general sign-in's (captains so far). */
export type RecoverPath = "/admin/recover" | "/sign-in/recover";
export type RecoverHref = { pathname: RecoverPath; query: Record<string, string> };

/** Each recovery page's message group (same keys in both), and its sign-in's group. */
export type RecoverTexts = "AdminRecover" | "SignInRecover";
export const LOGIN_TEXTS = { AdminRecover: "AdminLogin", SignInRecover: "SignIn" } as const satisfies Record<RecoverTexts, string>;
