// What comes after the admin turns on 2-step login (first sign-in, or the next
// sign-in after another admin removed their authenticator), from the session's
// factor verification age ([first factor, second factor] minutes, -1 = never).
//
// Clerk counts setting up an authenticator as setting it up, not as a 2-step
// sign-in: on a device Clerk already trusts (no emailed code), the session has no
// verified second factor, and requireRole() would refuse it. Then the admin logs
// in once more with a code from the new authenticator. Pure, so it is unit-tested.

export type AfterSetup = "console" | "signInAgain";

export function afterSetup(factorVerificationAge: readonly [number, number] | null | undefined): AfterSetup {
  const secondFactor = factorVerificationAge?.[1];
  return typeof secondFactor === "number" && Number.isFinite(secondFactor) && secondFactor >= 0 ? "console" : "signInAgain";
}
