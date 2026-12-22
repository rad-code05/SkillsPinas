import { describe, expect, it } from "vitest";
import { afterSecondFactorEnded, recoverStart } from "./recover-start";

const clerkError = (code: string, extra: Record<string, unknown> = {}) => ({ errors: [{ code, message: "Clerk's own English text" }], ...extra });

describe("recoverStart", () => {
  it("goes on to the code step when Clerk sent the code", () => {
    expect(recoverStart(null)).toEqual({ kind: "ok" });
    expect(recoverStart(undefined)).toEqual({ kind: "ok" });
  });

  it.each(["form_identifier_not_found", "form_password_or_identifier_incorrect", "user_locked", "strategy_for_user_invalid", "not_allowed_access"])(
    "hides %s behind the same code step (no reset behind it)",
    (code) => {
      expect(recoverStart(clerkError(code))).toEqual({ kind: "noAttempt" });
    },
  );

  it("stops on a rate limit, which says nothing about the account", () => {
    expect(recoverStart(clerkError("too_many_requests", { retryAfter: 12 }))).toEqual({ kind: "stop", error: { key: "rateLimited", waitSeconds: 12 } });
    expect(recoverStart(clerkError("too_many_requests"))).toEqual({ kind: "stop", error: { key: "tooManyAttempts" } });
  });

  it("stops on an answer we don't know (bot protection, new codes) instead of waiting for an email that never comes", () => {
    expect(recoverStart(clerkError("captcha_invalid"))).toEqual({ kind: "stop", error: { key: "generic" } });
    expect(recoverStart(clerkError("something_new"))).toEqual({ kind: "stop", error: { key: "generic" } });
  });

  it("stops when Clerk didn't answer at all (offline)", () => {
    expect(recoverStart(new TypeError("Failed to fetch"))).toEqual({ kind: "stop", error: { key: "generic" } });
  });
});

describe("afterSecondFactorEnded", () => {
  it("stays and shows a lockout, with its end time", () => {
    expect(afterSecondFactorEnded("locked")).toBe("stay");
    expect(afterSecondFactorEnded("lockedNoExpiry")).toBe("stay");
  });

  it("starts the reset again for anything else: the new password isn't saved before the code is accepted", () => {
    expect(afterSecondFactorEnded("sessionExpired")).toBe("restart");
    expect(afterSecondFactorEnded("generic")).toBe("restart");
  });
});
