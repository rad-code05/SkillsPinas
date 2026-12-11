// What comes after an accepted password, from Clerk's sign-in status and the second
// factors the account offers. Pure, so every branch is unit-tested.

export type AfterPassword = "email" | "totp" | "finish" | "notAllowed" | "generic";

export function afterPassword(status: string | null, factors: readonly { strategy: string }[]): AfterPassword {
  const offers = (strategy: string) => factors.some((f) => f.strategy === strategy);
  switch (status) {
    // New device before 2-step is set up (Clerk Device Trust): emailed code.
    case "needs_client_trust":
      return offers("email_code") ? "email" : "generic";
    case "complete":
      return "finish";
    // Admins sign in with an authenticator app only (never SMS).
    case "needs_second_factor":
      return offers("totp") ? "totp" : "notAllowed";
    default:
      return "generic";
  }
}
