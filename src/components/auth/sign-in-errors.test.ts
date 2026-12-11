import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import { signInErrorKey, type SignInErrorKey } from "./sign-in-errors";

const clerkError = (code: string) => ({ errors: [{ code, message: "Clerk's own English text" }] });

describe("signInErrorKey", () => {
  it.each<[string, SignInErrorKey]>([
    ["form_password_incorrect", "wrongCredentials"],
    // Same message as a wrong password, so the form doesn't reveal which emails exist.
    ["form_identifier_not_found", "wrongCredentials"],
    ["form_code_incorrect", "wrongCode"],
    ["verification_expired", "wrongCode"],
    ["too_many_requests", "tooManyAttempts"],
    ["user_locked", "tooManyAttempts"],
  ])("maps %s to %s", (code, key) => {
    expect(signInErrorKey(clerkError(code))).toBe(key);
  });

  it.each([undefined, null, new Error("network"), clerkError("something_new"), { errors: "nope" }])(
    "falls back to the generic message for %j",
    (error) => {
      expect(signInErrorKey(error)).toBe("generic");
    },
  );

  it("has an English message for every key it can return", () => {
    const keys: SignInErrorKey[] = ["emailFormat", "passwordRequired", "codeFormat", "wrongCredentials", "wrongCode", "tooManyAttempts", "mustConfirm", "notAllowed", "notReady", "copyFailed", "generic"];
    for (const key of keys) expect(en.AdminLogin.errors[key]).toBeTruthy();
  });
});
