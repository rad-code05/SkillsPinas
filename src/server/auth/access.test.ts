import { describe, expect, it } from "vitest";
import { decideAccess, isApplicant, secondFactorAge } from "./access";

const admin = { status: "active" as const, roles: ["admin" as const] };
const verified = { secondFactorAgeMinutes: 0 };
const authenticatorOnly = { authenticatorOn: true, hasPhoneNumber: false };

describe("decideAccess", () => {
  it("lets in an active admin with a verified second factor, authenticator on and no phone", () => {
    expect(decideAccess("admin", admin, verified, authenticatorOnly)).toEqual({ allowed: true });
  });

  it("refuses a user without the role", () => {
    expect(decideAccess("admin", { status: "active", roles: ["resident"] }, verified, authenticatorOnly)).toEqual({
      allowed: false,
      reason: "missing-role",
    });
  });

  it("refuses a disabled user even with the role", () => {
    expect(decideAccess("admin", { ...admin, status: "disabled" }, verified, authenticatorOnly)).toMatchObject({ reason: "disabled" });
  });

  it("refuses a session whose second factor was never verified", () => {
    expect(decideAccess("admin", admin, { secondFactorAgeMinutes: null }, authenticatorOnly)).toMatchObject({
      reason: "no-second-factor",
    });
  });

  it("refuses an admin account that has a phone number (SMS 2-step would be possible)", () => {
    expect(decideAccess("admin", admin, verified, { authenticatorOn: true, hasPhoneNumber: true })).toMatchObject({
      reason: "sms-not-allowed",
    });
  });

  it("refuses an admin account without the authenticator app", () => {
    expect(decideAccess("admin", admin, verified, { authenticatorOn: false, hasPhoneNumber: false })).toMatchObject({
      reason: "no-authenticator",
    });
  });

  it("doesn't apply the admin-only phone rule to other roles", () => {
    const worker = { status: "active" as const, roles: ["worker" as const] };
    expect(decideAccess("worker", worker, verified, { authenticatorOn: false, hasPhoneNumber: true })).toEqual({ allowed: true });
  });
});

describe("secondFactorAge", () => {
  it.each([
    [[3, 0], 0],
    [[10, 7], 7],
    [[3, -1], null],
    [undefined, null],
    [[3], null],
    [["3", "0"], null],
    [[3, Number.NaN], null],
    ["0,0", null],
  ])("reads fva %j as %j", (fva, expected) => {
    expect(secondFactorAge(fva)).toBe(expected);
  });
});

describe("isApplicant", () => {
  const user = { status: "active" as const, roles: [] };
  const twoStep = { secondFactorAgeMinutes: 2 };
  it("is an applicant with 2-step, no role and an open application", () => {
    for (const status of ["unfinished", "awaiting_check", "returned", "rejected"] as const) {
      expect(isApplicant(user, twoStep, { status }, authenticatorOnly)).toBe(true);
    }
  });
  it("is not without 2-step, with any role, when disabled, without an application or once activated", () => {
    expect(isApplicant(user, { secondFactorAgeMinutes: null }, { status: "unfinished" }, authenticatorOnly)).toBe(false);
    expect(isApplicant({ status: "active", roles: ["admin"] }, twoStep, { status: "unfinished" }, authenticatorOnly)).toBe(false);
    expect(isApplicant({ status: "active", roles: ["captain"] }, twoStep, { status: "unfinished" }, authenticatorOnly)).toBe(false);
    expect(isApplicant({ status: "disabled", roles: [] }, twoStep, { status: "unfinished" }, authenticatorOnly)).toBe(false);
    expect(isApplicant(user, twoStep, null, authenticatorOnly)).toBe(false);
    expect(isApplicant(user, twoStep, { status: "activated" }, authenticatorOnly)).toBe(false);
  });
  it("is not with a phone number on the account (SMS) or without the authenticator (#45)", () => {
    expect(isApplicant(user, twoStep, { status: "unfinished" }, { authenticatorOn: true, hasPhoneNumber: true })).toBe(false);
    expect(isApplicant(user, twoStep, { status: "unfinished" }, { authenticatorOn: false, hasPhoneNumber: false })).toBe(false);
  });
});
