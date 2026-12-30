import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemorySender } from "@/server/email/fake";
import { decisionEmailKey, sendDecisionEmailAgain, type DecisionEmailStore } from "./decision-email";

const APP = "aaaaaaaa-0000-4000-8000-00000000000a";
const DECIDED = "2026-12-30T05:06:30.123456+00:00";
const base = {
  full_name: "Juana Dela Cruz-Test",
  email: "juana@example.com",
  language: "tl",
  barangay_name: "Masagana-Test",
  city_name: "Bagong Pag-asa-Test",
  decided_at: DECIDED,
  emailed_at: null,
};
const activatedRow = { ...base, status: "activated", reasons: null, documents: null, has_note: false };
const returnedRow = { ...base, status: "returned", reasons: ["name_mismatch"], documents: ["id", "oath"], has_note: false };

function setup(data: unknown) {
  const store: DecisionEmailStore = {
    read: vi.fn(async () => ({ data, error: null })),
    markEmailed: vi.fn(async () => ({ data: true, error: null })),
  };
  const email = createMemorySender();
  return { store, email, deps: { store, email, baseUrl: "https://skills-pinas.vercel.app" } };
}

afterEach(() => vi.restoreAllMocks());

describe("sendDecisionEmailAgain (slice 2.3.3)", () => {
  it("sends the activation email again with the activation's own key, then records it", async () => {
    const { store, email, deps } = setup([activatedRow]);
    await expect(sendDecisionEmailAgain(deps, APP)).resolves.toEqual({ kind: "sent" });
    expect(email.sent[0]).toMatchObject({ to: "juana@example.com", idempotencyKey: `captain-activated/${APP}` });
    expect(store.markEmailed).toHaveBeenCalledWith(APP, "activated", null);
  });

  it("sends the return email again with the same key as the first send", async () => {
    const { store, email, deps } = setup([returnedRow]);
    await expect(sendDecisionEmailAgain(deps, APP)).resolves.toEqual({ kind: "sent" });
    expect(email.sent[0].idempotencyKey).toBe(`captain-returned/${APP}/${Date.parse(DECIDED)}`);
    expect(email.sent[0].text).toContain("https://skills-pinas.vercel.app/tl/sign-in");
    expect(store.markEmailed).toHaveBeenCalledWith(APP, "returned", DECIDED);
  });

  it("sends nothing when the email already went out", async () => {
    const { email, deps } = setup([{ ...activatedRow, emailed_at: DECIDED }]);
    await expect(sendDecisionEmailAgain(deps, APP)).resolves.toEqual({ kind: "sent" });
    expect(email.sent).toHaveLength(0);
  });

  it("is not found for no row (no longer activated or returned) or a broken id", async () => {
    const { store, deps } = setup([]);
    await expect(sendDecisionEmailAgain(deps, APP)).resolves.toEqual({ kind: "not-found" });
    await expect(sendDecisionEmailAgain(deps, "x")).resolves.toEqual({ kind: "not-found" });
    expect(store.read).toHaveBeenCalledTimes(1);
  });

  it("fails when the email fails again, the read fails, or a return lost its reasons", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = setup([activatedRow]);
    failing.email.fail = "resend_429";
    await expect(sendDecisionEmailAgain(failing.deps, APP)).resolves.toEqual({ kind: "failed" });
    expect(failing.store.markEmailed).not.toHaveBeenCalled();
    const readFails = setup(null);
    vi.mocked(readFails.store.read).mockResolvedValueOnce({ data: null, error: { code: "42501" } });
    await expect(sendDecisionEmailAgain(readFails.deps, APP)).resolves.toEqual({ kind: "failed" });
    await expect(sendDecisionEmailAgain(setup([{ ...returnedRow, reasons: null }]).deps, APP)).resolves.toEqual({ kind: "failed" });
  });

  it("keys a later return apart from an earlier one", () => {
    const decision = { applicationId: APP, fullName: "J", email: "j@example.com", language: "en", barangay: "B", city: "C", reasons: ["other"], documents: ["id"], hasNote: true } as const;
    expect(decisionEmailKey({ ...decision, status: "returned", returnedAt: "2026-12-30T05:00:00Z" })).not.toBe(
      decisionEmailKey({ ...decision, status: "returned", returnedAt: "2026-12-31T05:00:00Z" }),
    );
  });
});
