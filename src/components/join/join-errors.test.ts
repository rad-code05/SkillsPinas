import { describe, expect, it } from "vitest";
import { emailAlreadyHasAccount } from "./join-errors";

describe("emailAlreadyHasAccount", () => {
  it("is true only for Clerk's form_identifier_exists", () => {
    expect(emailAlreadyHasAccount({ errors: [{ code: "form_password_pwned" }, { code: "form_identifier_exists" }] })).toBe(true);
    expect(emailAlreadyHasAccount({ errors: [{ code: "form_password_pwned" }] })).toBe(false);
    for (const odd of [null, undefined, "form_identifier_exists", { errors: "x" }, { errors: [null] }]) {
      expect(emailAlreadyHasAccount(odd)).toBe(false);
    }
  });
});
