import { describe, expect, it, vi } from "vitest";
import { checkInviteCode, ipHash, normalizeInviteCode, type CheckDeps, type InviteCodeStore } from "./invite-code";

const KEY = "k".repeat(32);
const VALID_ROW = { outcome: "valid", full_name: "Juana Test", barangay_name: "Lipata", city_name: "Surigao City", expires_at: "2026-12-24T00:00:00+00:00" };

function deps(answer: { data: unknown; error: { code?: string } | null }) {
  const check = vi.fn<InviteCodeStore["check"]>(async () => answer);
  const log = vi.fn<CheckDeps["log"]>();
  return { check, log, deps: { store: { check }, key: KEY, log } satisfies CheckDeps };
}

describe("normalizeInviteCode", () => {
  it("drops spaces and hyphens and upper-cases", () => {
    expect(normalizeInviteCode(" k7mq-2xhb 9r ")).toBe("K7MQ2XHB9R");
  });
  it.each([
    ["nine characters", "K7MQ2XHB9"],
    ["eleven characters", "K7MQ2XHB9RR"],
    ["a look-alike letter O", "K7MQ2XHBOR"],
    ["a look-alike digit 1", "K7MQ2XHB1R"],
    ["other punctuation", "K7MQ2XHB9R!"],
    ["empty", ""],
  ])("refuses %s", (_, input) => {
    expect(normalizeInviteCode(input)).toBeNull();
  });
  it("looks at no more than 64 characters", () => {
    expect(normalizeInviteCode("K7MQ2XHB9R" + " ".repeat(60) + "X")).toBe("K7MQ2XHB9R");
  });
});

describe("ipHash", () => {
  it("is a keyed SHA-256 in lowercase hex, the same for the same IP", () => {
    expect(ipHash("203.0.113.9", KEY)).toMatch(/^[0-9a-f]{64}$/);
    expect(ipHash("203.0.113.9", KEY)).toBe(ipHash("203.0.113.9", KEY));
  });
  it("differs by IP and by key", () => {
    expect(ipHash("203.0.113.9", KEY)).not.toBe(ipHash("203.0.113.10", KEY));
    expect(ipHash("203.0.113.9", KEY)).not.toBe(ipHash("203.0.113.9", "j".repeat(32)));
  });
  it("refuses a key shorter than 32 characters", () => {
    expect(() => ipHash("203.0.113.9", "short")).toThrow();
  });
});

describe("checkInviteCode", () => {
  it("passes the tidy code and the keyed IP hash to the database", async () => {
    const d = deps({ data: [VALID_ROW], error: null });
    await checkInviteCode(" k7mq-2xhb-9r ", "203.0.113.9", d.deps);
    expect(d.check).toHaveBeenCalledWith("K7MQ2XHB9R", ipHash("203.0.113.9", KEY));
  });

  it("returns the invite card for a valid code", async () => {
    const d = deps({ data: [VALID_ROW], error: null });
    expect(await checkInviteCode("K7MQ2XHB9R", "203.0.113.9", d.deps)).toEqual({
      kind: "valid",
      invite: { fullName: "Juana Test", barangay: "Lipata", city: "Surigao City", expiresAt: "2026-12-24T00:00:00+00:00" },
    });
  });

  it.each([null, 42, "", "K7MQ2XHB9", "not a code at all"])("answers wrong for %j without a database call", async (input) => {
    const d = deps({ data: [VALID_ROW], error: null });
    expect(await checkInviteCode(input, "203.0.113.9", d.deps)).toEqual({ kind: "wrong" });
    expect(d.check).not.toHaveBeenCalled();
  });

  it.each([
    ["wrong", "wrong"],
    ["used", "used"],
    ["expired", "expired"],
    ["revoked", "revoked"],
    ["rate_limited", "rate-limited"],
    ["busy", "rate-limited"],
  ])("maps %s to %s", async (outcome, kind) => {
    const d = deps({ data: [{ outcome, full_name: null, barangay_name: null, city_name: null, expires_at: null }], error: null });
    expect(await checkInviteCode("K7MQ2XHB9R", "203.0.113.9", d.deps)).toEqual({ kind });
  });

  it("logs when the global cap is reached, without the IP or code", async () => {
    const d = deps({ data: [{ outcome: "busy" }], error: null });
    await checkInviteCode("K7MQ2XHB9R", "203.0.113.9", d.deps);
    expect(d.log).toHaveBeenCalledWith("join: global code-check cap reached", {});
    expect(JSON.stringify(d.log.mock.calls)).not.toMatch(/K7MQ2XHB9R|203\.0\.113\.9/);
  });

  it("puts visitors without an IP in one shared bucket", async () => {
    const d = deps({ data: [VALID_ROW], error: null });
    await checkInviteCode("K7MQ2XHB9R", null, d.deps);
    expect(d.check).toHaveBeenCalledWith("K7MQ2XHB9R", ipHash("unknown", KEY));
  });

  it.each([undefined, "", "short"])("fails without a usable key (%j), never sending an unkeyed hash", async (key) => {
    const d = deps({ data: [VALID_ROW], error: null });
    expect(await checkInviteCode("K7MQ2XHB9R", "203.0.113.9", { ...d.deps, key })).toEqual({ kind: "failed" });
    expect(d.check).not.toHaveBeenCalled();
    expect(d.log).toHaveBeenCalledWith("join: IP_HASH_KEY is missing or too short", {});
  });

  it("fails with the error code only when the database refuses", async () => {
    const d = deps({ data: null, error: { code: "42501" } });
    expect(await checkInviteCode("K7MQ2XHB9R", "203.0.113.9", d.deps)).toEqual({ kind: "failed" });
    expect(d.log).toHaveBeenCalledWith("join: code check failed", { code: "42501" });
  });

  it.each([
    ["no rows", []],
    ["two rows", [VALID_ROW, VALID_ROW]],
    ["an unknown outcome", [{ outcome: "maybe" }]],
    ["a valid row without its card", [{ outcome: "valid", full_name: null }]],
  ])("fails on %s", async (_, data) => {
    const d = deps({ data, error: null });
    expect(await checkInviteCode("K7MQ2XHB9R", "203.0.113.9", d.deps)).toEqual({ kind: "failed" });
  });
});
