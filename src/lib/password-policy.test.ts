import { describe, expect, it } from "vitest";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH, passwordLongEnough, passwordTooLong } from "./password-policy";

describe("password policy (must match the Clerk dashboard)", () => {
  it("needs at least 15 characters", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(15);
    expect(passwordLongEnough("a".repeat(14))).toBe(false);
    expect(passwordLongEnough("a".repeat(15))).toBe(true);
  });

  it("counts Clerk's upper limit in bytes, not characters", () => {
    expect(passwordTooLong("a".repeat(PASSWORD_MAX_BYTES))).toBe(false);
    expect(passwordTooLong("a".repeat(PASSWORD_MAX_BYTES + 1))).toBe(true);
    // 40 × "ñ" is 40 characters but 80 bytes.
    expect(passwordTooLong("ñ".repeat(40))).toBe(true);
  });
});
