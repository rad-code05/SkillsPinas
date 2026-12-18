import { describe, expect, it, vi } from "vitest";
import { beginCaptainJoin, claimCaptainInvite, type BeginDeps, type ClaimStore, type NewAccount } from "./captain-join";

const KEY = "k".repeat(32);
const CODE = "AAAAAAAAA2";
const EMAIL = "juana@example.com";

function beginDeps(answer: { data: unknown; error: { code?: string } | null }, ticket: string | null = "tkt_1"): BeginDeps & {
  logs: [string, Record<string, string>][];
} {
  const logs: [string, Record<string, string>][] = [];
  return {
    store: { begin: vi.fn(async () => answer) },
    key: KEY,
    issueTicket: vi.fn(async () => ticket),
    log: (message, detail) => logs.push([message, detail]),
    logs,
  };
}

describe("beginCaptainJoin", () => {
  it("returns the email and a ticket for an open invite", async () => {
    const deps = beginDeps({ data: [{ outcome: "valid", email: EMAIL }], error: null });
    expect(await beginCaptainJoin(" aaaa-aaaaa2 ", "1.2.3.4", deps)).toEqual({ kind: "ready", email: EMAIL, ticket: "tkt_1" });
    expect(deps.store.begin).toHaveBeenCalledWith(CODE, expect.stringMatching(/^[0-9a-f]{64}$/));
    expect(deps.issueTicket).toHaveBeenCalledWith(EMAIL);
  });

  it("answers wrong without asking the database when the input isn't a whole code", async () => {
    const deps = beginDeps({ data: [], error: null });
    for (const input of ["AAAAAAAAA", "", 42, null, "A".repeat(200)]) {
      expect(await beginCaptainJoin(input, null, deps)).toEqual({ kind: "wrong" });
    }
    expect(deps.store.begin).not.toHaveBeenCalled();
  });

  it.each([
    ["wrong", "wrong"],
    ["used", "used"],
    ["expired", "expired"],
    ["revoked", "revoked"],
    ["rate_limited", "rate-limited"],
    ["busy", "rate-limited"],
  ])("passes on %s as %s and issues no ticket", async (outcome, kind) => {
    const deps = beginDeps({ data: [{ outcome, email: null }], error: null });
    expect(await beginCaptainJoin(CODE, null, deps)).toEqual({ kind });
    expect(deps.issueTicket).not.toHaveBeenCalled();
  });

  it("fails closed without the IP key", async () => {
    const deps = { ...beginDeps({ data: [{ outcome: "valid", email: EMAIL }], error: null }), key: undefined };
    expect(await beginCaptainJoin(CODE, null, deps)).toEqual({ kind: "failed" });
    expect(deps.store.begin).not.toHaveBeenCalled();
  });

  it("fails on a database error, an odd answer, or no ticket", async () => {
    expect(await beginCaptainJoin(CODE, null, beginDeps({ data: null, error: { code: "PGRST202" } }))).toEqual({ kind: "failed" });
    expect(await beginCaptainJoin(CODE, null, beginDeps({ data: [{ outcome: "valid", email: "not-an-email" }], error: null }))).toEqual({
      kind: "failed",
    });
    expect(await beginCaptainJoin(CODE, null, beginDeps({ data: [{ outcome: "valid", email: EMAIL }], error: null }, null))).toEqual({
      kind: "failed",
    });
  });

  it("fails when the ticket can't be made, logging the error's class only", async () => {
    const deps = beginDeps({ data: [{ outcome: "valid", email: EMAIL }], error: null });
    deps.issueTicket = vi.fn(async () => {
      throw new TypeError(`no invitation for ${EMAIL}`);
    });
    expect(await beginCaptainJoin(CODE, null, deps)).toEqual({ kind: "failed" });
    expect(JSON.stringify(deps.logs)).not.toContain(EMAIL);
    expect(deps.logs).toContainEqual(["join: sign-up ticket failed", { error: "TypeError" }]);
  });
});

function account(answer: { data: unknown; error: { code?: string } | null }, email: string | null = EMAIL) {
  const claims: ClaimStore = { claim: vi.fn(async () => answer) };
  const deleteAccount = vi.fn(async () => undefined);
  const value: NewAccount = { email, claims, deleteAccount };
  const logs: [string, Record<string, string>][] = [];
  return { value, claims, deleteAccount, logs, deps: { account: async () => value, log: (m: string, d: Record<string, string>) => logs.push([m, d]) } };
}

describe("claimCaptainInvite", () => {
  it("claims with the account's own email and keeps the account", async () => {
    const a = account({ data: "claimed", error: null });
    expect(await claimCaptainInvite("aaaaa aaaa2", a.deps)).toEqual({ kind: "claimed" });
    expect(a.claims.claim).toHaveBeenCalledWith(CODE, EMAIL);
    expect(a.deleteAccount).not.toHaveBeenCalled();
  });

  it("needs a signed-in account", async () => {
    expect(await claimCaptainInvite(CODE, { account: async () => null, log: () => undefined })).toEqual({ kind: "not-signed-in" });
  });

  it.each([
    ["wrong", "wrong"],
    ["used", "used"],
    ["expired", "expired"],
    ["revoked", "revoked"],
    ["email_mismatch", "failed"],
  ])("deletes the new account after a final refusal (%s)", async (outcome, kind) => {
    const a = account({ data: outcome, error: null });
    expect(await claimCaptainInvite(CODE, a.deps)).toEqual({ kind });
    expect(a.deleteAccount).toHaveBeenCalledOnce();
    expect(JSON.stringify(a.logs)).not.toContain(CODE);
    expect(JSON.stringify(a.logs)).not.toContain(EMAIL);
  });

  it("deletes the new account when the input isn't a code or the account has no email, without asking the database", async () => {
    const notACode = account({ data: "claimed", error: null });
    expect(await claimCaptainInvite("nope", notACode.deps)).toEqual({ kind: "wrong" });
    const noEmail = account({ data: "claimed", error: null }, null);
    expect(await claimCaptainInvite(CODE, noEmail.deps)).toEqual({ kind: "failed" });
    for (const a of [notACode, noEmail]) {
      expect(a.claims.claim).not.toHaveBeenCalled();
      expect(a.deleteAccount).toHaveBeenCalledOnce();
    }
  });

  it("never deletes an account that already belongs to someone", async () => {
    const a = account({ data: "already_linked", error: null });
    expect(await claimCaptainInvite(CODE, a.deps)).toEqual({ kind: "taken" });
    expect(a.deleteAccount).not.toHaveBeenCalled();
  });

  it("keeps the account after a database error or an odd answer (the claim may be saved; retry is safe)", async () => {
    for (const answer of [{ data: null, error: { code: "57014" } }, { data: "maybe", error: null }]) {
      const a = account(answer);
      expect(await claimCaptainInvite(CODE, a.deps)).toEqual({ kind: "failed" });
      expect(a.deleteAccount).not.toHaveBeenCalled();
    }
  });

  it("still answers when deleting the account fails, and logs the error's class only", async () => {
    const a = account({ data: "used", error: null });
    a.value.deleteAccount = vi.fn(async () => {
      throw new RangeError(`cannot delete ${EMAIL}`);
    });
    expect(await claimCaptainInvite(CODE, a.deps)).toEqual({ kind: "used" });
    expect(a.logs).toContainEqual(["join: deleting the unclaimed account failed", { error: "RangeError" }]);
    expect(JSON.stringify(a.logs)).not.toContain(EMAIL);
  });
});
