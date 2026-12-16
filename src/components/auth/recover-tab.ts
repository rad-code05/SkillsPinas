// The admin recovery page's tabs, named in the address (`?tab=authenticator`).
// Pure, so the login (a client component) can link to a tab without loading the tabs.

export type RecoverTab = "password" | "authenticator";

/** The `tab` value in the address ("Forgot password" is the default, with none). */
export const RECOVER_TAB_PARAM = "tab";

export function recoverTabFrom(value: string | string[] | undefined): RecoverTab {
  return value === "authenticator" ? "authenticator" : "password";
}
