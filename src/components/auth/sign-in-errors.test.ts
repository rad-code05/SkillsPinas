import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import { BACKUP_CODE, errorOnStep, normalizeBackupCode, signInError, signInErrorKey, type SignInErrorKey, emailAlreadyHasAccount } from "./sign-in-errors";

const clerkError = (code: string) => ({ errors: [{ code, message: "Clerk's own English text" }] });

describe("signInErrorKey", () => {
  it.each<[string, SignInErrorKey]>([
    ["form_password_incorrect", "wrongCredentials"],
    // Same message as a wrong password, so the form doesn't reveal which emails exist.
    ["form_identifier_not_found", "wrongCredentials"],
    // What Clerk sends instead under "Strict" user enumeration protection.
    ["form_password_or_identifier_incorrect", "wrongCredentials"],
    ["form_code_incorrect", "wrongCode"],
    ["verification_expired", "sessionExpired"],
    ["verification_attempts_exceeded", "tooManyAttempts"],
    ["form_password_length_too_short", "passwordTooShort"],
    ["form_password_size_in_bytes_exceeded", "passwordTooLong"],
    ["form_password_pwned", "passwordCompromised"],
    ["form_password_compromised", "passwordCompromised"],
    ["form_password_not_strong_enough", "passwordRejected"],
    ["form_password_validation_failed", "passwordRejected"],
    ["form_password_matches_identifier", "passwordRejected"],
    ["form_password_pwned__sign_in", "passwordLeaked"],
    ["form_password_compromised__sign_in", "passwordLeaked"],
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
    const keys: SignInErrorKey[] = ["emailFormat", "passwordRequired", "codeFormat", "backupCodeFormat", "wrongCredentials", "wrongCode", "wrongBackupCode", "tooManyAttempts", "rateLimited", "locked", "lockedNoExpiry", "sessionExpired", "mustConfirm", "notAllowed", "copyFailed", "passwordTooShort", "passwordTooLong", "passwordCompromised", "passwordRejected", "passwordLeaked", "resetExpired", "generic"];
    for (const key of keys) expect(en.AdminLogin.errors[key]).toBeTruthy();
  });
});

describe("backup codes", () => {
  it("drops spaces and folds capitals (Clerk's codes are lowercase)", () => {
    expect(normalizeBackupCode(" ab12 CD34\n")).toBe("ab12cd34");
  });
  it("accepts letters, digits and dashes", () => {
    expect(BACKUP_CODE.test("4821-0937")).toBe(true);
    expect(BACKUP_CODE.test("a1b2c3d4")).toBe(true);
  });
  it("refuses empty, too short or odd input", () => {
    expect(BACKUP_CODE.test("")).toBe(false);
    expect(BACKUP_CODE.test("abc")).toBe(false);
    expect(BACKUP_CODE.test("ab12;drop")).toBe(false);
    expect(BACKUP_CODE.test("a".repeat(33))).toBe(false);
  });
});

describe("lockout and rate limits", () => {
  const now = Date.UTC(2026, 11, 11, 7, 0, 0);

  it("gives the lockout's end time from Clerk's seconds left", () => {
    const error = { errors: [{ code: "user_locked", message: "x", meta: { lockoutExpiresInSeconds: 1800 } }] };
    expect(signInError(error, now)).toEqual({ key: "locked", lockedUntil: now + 1_800_000 });
  });

  it("says ask another admin when the lockout has no end", () => {
    expect(signInError(clerkError("user_locked"), now)).toEqual({ key: "lockedNoExpiry" });
    const zero = { errors: [{ code: "user_locked", meta: { lockoutExpiresInSeconds: 0 } }] };
    expect(signInError(zero, now)).toEqual({ key: "lockedNoExpiry" });
  });

  it("gives the wait from Clerk's Retry-After, rounded up", () => {
    const error = { ...clerkError("too_many_requests"), retryAfter: 7.2 };
    expect(signInError(error, now)).toEqual({ key: "rateLimited", waitSeconds: 8 });
  });

  it("falls back to the general message without a usable Retry-After", () => {
    expect(signInError(clerkError("too_many_requests"), now)).toEqual({ key: "tooManyAttempts" });
    expect(signInError({ ...clerkError("too_many_requests"), retryAfter: "soon" }, now)).toEqual({ key: "tooManyAttempts" });
  });

  it("uses the first error code it knows", () => {
    const error = { errors: [{ code: "something_new" }, { code: "form_code_incorrect" }] };
    expect(signInError(error, now)).toEqual({ key: "wrongCode" });
  });
});

describe("errorOnStep", () => {
  it.each([
    ["sessionExpired", "signin", "sessionExpired", true],
    ["sessionExpired", "totp", "sessionExpired", true],
    ["sessionExpired", "email", "wrongCode", false],
    ["sessionExpired", "setup", "generic", false],
    ["sessionExpired", "backup", "generic", false],
    ["locked", "totp", "locked", true],
    ["lockedNoExpiry", "email", "lockedNoExpiry", true],
    ["locked", "signin", "locked", false],
    ["wrongCode", "totp", "wrongCode", false],
    ["rateLimited", "totp", "rateLimited", false],
    // Password reset: an expired code can be sent again; an expired attempt starts over.
    ["sessionExpired", "resetCode", "wrongCode", false],
    ["sessionExpired", "find", "resetExpired", true],
    ["sessionExpired", "newPassword", "resetExpired", true],
    ["locked", "resetCode", "locked", true],
    ["passwordTooShort", "newPassword", "passwordTooShort", false],
  ] as const)("%s on %s → %s (restart: %s)", (key, step, shown, restart) => {
    expect(errorOnStep(key, step)).toEqual({ key: shown, restart });
  });
});

describe("emailAlreadyHasAccount", () => {
  it("is true only for Clerk's form_identifier_exists", () => {
    expect(emailAlreadyHasAccount({ errors: [{ code: "form_password_pwned" }, { code: "form_identifier_exists" }] })).toBe(true);
    expect(emailAlreadyHasAccount({ errors: [{ code: "form_password_pwned" }] })).toBe(false);
    for (const odd of [null, undefined, "form_identifier_exists", { errors: "x" }, { errors: [null] }]) {
      expect(emailAlreadyHasAccount(odd)).toBe(false);
    }
  });
});
