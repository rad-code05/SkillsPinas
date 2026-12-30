import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemorySender } from "@/server/email/fake";
import type { DecisionEmailStore } from "./decision-email";
import { returnApplication, type ReturnStore } from "./return";

const APP = "aaaaaaaa-0000-4000-8000-00000000000a";
const RETURNED_AT = "2026-12-30T05:06:30.123456+00:00";
const form = { applicationId: APP, reasons: ["unreadable"], documents: ["id"], note: "" };
const returnedRow = {
  outcome: "returned",
  full_name: "Juana Dela Cruz-Test",
  email: "juana@example.com",
  language: "ceb",
  barangay_name: "Masagana-Test",
  city_name: "Bagong Pag-asa-Test",
  returned_at: RETURNED_AT,
  has_note: true,
};
const refusal = (outcome: string) => ({ outcome, full_name: null, email: null, language: null, barangay_name: null, city_name: null, returned_at: null, has_note: null });

function setup(answer: { data: unknown; error: { code?: string } | null } = { data: [returnedRow], error: null }) {
  const store: ReturnStore = { returnApplication: vi.fn(async () => answer) };
  const emailStore: DecisionEmailStore = { markEmailed: vi.fn(async () => ({ data: true, error: null })), read: vi.fn() };
  const email = createMemorySender();
  return { store, emailStore, email, deps: { store, emailStore, email, baseUrl: "https://skills-pinas.vercel.app" } };
}

afterEach(() => vi.restoreAllMocks());

describe("returnApplication (slice 2.3.3)", () => {
  it("returns, emails the reasons and documents in the captain's language, and records the email", async () => {
    const { store, emailStore, email, deps } = setup();
    const result = await returnApplication(deps, { ...form, reasons: ["other", "unreadable", "other"], documents: ["oath", "id"], note: "  The ID photo is blurry.  " });
    expect(result).toEqual({ kind: "returned", emailed: true });
    expect(store.returnApplication).toHaveBeenCalledWith(APP, ["other", "unreadable"], ["oath", "id"], "The ID photo is blurry.");
    expect(email.sent).toHaveLength(1);
    const sent = email.sent[0];
    expect(sent).toMatchObject({ to: "juana@example.com", idempotencyKey: `captain-returned/${APP}/${Date.parse(RETURNED_AT)}` });
    expect(sent.html).toContain('lang="ceb"');
    expect(sent.text).toContain("https://skills-pinas.vercel.app/ceb/sign-in");
    // Never the note: free text stays behind the sign-in.
    expect(sent.text).not.toContain("blurry");
    expect(sent.html).not.toContain("blurry");
    expect(emailStore.markEmailed).toHaveBeenCalledWith(APP, "returned", RETURNED_AT);
  });

  it("sends no note to the database when there is none, and the email doesn't mention one", async () => {
    const { store, email, deps } = setup({ data: [{ ...returnedRow, has_note: false }], error: null });
    await returnApplication(deps, form);
    expect(store.returnApplication).toHaveBeenCalledWith(APP, ["unreadable"], ["id"], null);
    expect(email.sent[0].text).not.toMatch(/admin's note|nota sa admin/);
  });

  it.each([
    [{ ...form, reasons: [] }, "reasons"],
    [{ ...form, reasons: ["not_the_holder"] }, "reasons"],
    [{ ...form, reasons: undefined }, "reasons"],
    [{ ...form, applicationId: "nope" }, "reasons"],
    [{ ...form, documents: [] }, "documents"],
    [{ ...form, documents: ["selfie"] }, "documents"],
    [{ ...form, reasons: ["other"], note: "   " }, "note"],
    [{ ...form, note: "x".repeat(501) }, "note"],
    [{ ...form, reasons: [], documents: [] }, "reasons"],
  ])("refuses a form before asking the database (%o)", async (bad, field) => {
    const { store, email, deps } = setup();
    await expect(returnApplication(deps, bad)).resolves.toEqual({ kind: "invalid", field });
    expect(store.returnApplication).not.toHaveBeenCalled();
    expect(email.sent).toHaveLength(0);
  });

  it("takes a 500-character note", async () => {
    const { deps } = setup();
    await expect(returnApplication(deps, { ...form, note: "x".repeat(500) })).resolves.toEqual({ kind: "returned", emailed: true });
  });

  it.each([
    ["wrong_state", { kind: "wrong-state" }],
    ["not_found", { kind: "not-found" }],
    ["invalid", { kind: "failed" }],
  ])("maps the database's %s, and emails nobody", async (outcome, expected) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { email, deps } = setup({ data: [refusal(outcome)], error: null });
    await expect(returnApplication(deps, form)).resolves.toEqual(expected);
    expect(email.sent).toHaveLength(0);
  });

  it("fails on a database error or an unexpected answer, logging codes only", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(returnApplication(setup({ data: null, error: { code: "42501" } }).deps, form)).resolves.toEqual({ kind: "failed" });
    expect(log).toHaveBeenCalledWith("admin return: refused", { code: "42501" });
    await expect(returnApplication(setup({ data: [], error: null }).deps, form)).resolves.toEqual({ kind: "failed" });
    const thrown = setup();
    vi.mocked(thrown.store.returnApplication).mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(returnApplication(thrown.deps, form)).resolves.toEqual({ kind: "failed" });
  });

  it("stays returned when the email fails, records nothing, and logs no address or note", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { email, emailStore, deps } = setup();
    email.fail = "resend_403";
    await expect(returnApplication(deps, { ...form, reasons: ["other"], note: "Call Juana" })).resolves.toEqual({ kind: "returned", emailed: false });
    expect(emailStore.markEmailed).not.toHaveBeenCalled();
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).not.toContain("juana@example.com");
    expect(logged).not.toContain("Juana");
  });

  it("still reports the email as sent when only recording it failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { emailStore, deps } = setup();
    vi.mocked(emailStore.markEmailed).mockResolvedValueOnce({ data: null, error: { code: "57014" } });
    await expect(returnApplication(deps, form)).resolves.toEqual({ kind: "returned", emailed: true });
  });
});
