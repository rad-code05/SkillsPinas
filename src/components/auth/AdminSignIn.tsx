"use client";

import { SignInFlow, type RecoverHref, type SignInDestination } from "./SignInFlow";

export type { RecoverHref } from "./SignInFlow";

// The admin sign-in (canvas Join, admin variant; stories 1.3 and 1.4): the shared
// sign-in flow with the admin's texts, password reset and console.
export function AdminSignIn({
  logo,
  notAllowed,
  expired,
  authenticatorSetUp,
  recoverHref,
  returnPath,
  checkAdminAccount,
  afterSignIn,
}: {
  /** `<SignInLogo />` from the server page. */
  logo: React.ReactNode;
  notAllowed: boolean;
  /** The admin's session ended (or was ended): "Please sign in again". */
  expired: boolean;
  /** Sent here by the password reset to finish signing in with the new password. */
  /** Sent back here after turning on 2-step on a trusted device: log in with the new authenticator. */
  authenticatorSetUp: boolean;
  /** "Forgot?": the password reset, keeping the page to return to. */
  recoverHref: RecoverHref;
  /** Where to go if afterSignIn fails: the staff page asked for (checked on the server) or the console. */
  returnPath: string;
  /** Server action: may the signed-in (pending) account be an admin? Refuses and ends it if not. */
  checkAdminAccount: () => Promise<boolean>;
  /**
   * Server action: remember this browser had a session (for "Please sign in again")
   * and answer where to go: the page asked for if the person's roles open it, else
   * their home (the console, or Helpdesk home: slice P.2.0).
   */
  afterSignIn: () => Promise<string>;
}) {
  return (
    <SignInFlow
      logo={logo}
      texts="AdminLogin"
      loginPath="/admin/login"
      loginQuery={recoverHref.query}
      notAllowed={notAllowed}
      expired={expired}
      authenticatorSetUp={authenticatorSetUp}
      recoverHref={recoverHref}
      checkAccount={async () => ((await checkAdminAccount()) ? "allowed" : "refused")}
      destination={async (): Promise<SignInDestination> => {
        // A failure only loses the "Please sign in again" message and the role's home:
        // go to the page asked for anyway (its own check sends a helpdesk member home).
        const href = await afterSignIn().catch(() => returnPath);
        return { kind: "go", href };
      }}
    />
  );
}
