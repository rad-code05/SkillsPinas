import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemorySender } from "@/server/email/fake";
import { activateApplication, captainSignInUrl, type ActivateStore } from "./activate";
import type { DecisionEmailStore } from "./decision-email";

const APP = "aaaaaaaa-0000-4000-8000-00000000000a";
const form = { applicationId: APP, dilgConfirmed: "on", dilgDate: "2026-12-27" };
const activatedRow = {
  outcome: "activated",
  full_name: "Juana Dela Cruz-Test",
  email: "juana@example.com",
  language: "tl",
  barangay_name: "Masagana-Test",
  city_name: "Bagong Pag-asa-Test",
};
const refusal = (outcome: string) => ({ outcome, full_name: null, email: null, language: null, barangay_name: null, city_name: null });

function setup(answer: { data: unknown; error: { code?: string } | null } = { data: [activatedRow], error: null }) {
  const store: ActivateStore = { activate: vi.fn(async () => answer) };
  const emailStore: DecisionEmailStore = { markEmailed: vi.fn(async () => ({ data: true, error: null })), read: vi.fn() };
  const email = createMemorySender();
  return { store, emailStore, email, deps: { store, emailStore, email, baseUrl: "https://skills-pinas.vercel.app" } };
}

afterEach(() => vi.restoreAllMocks());

describe("activateApplication (slice 2.3.2)", () => {
  it("activates, then emails the captain in their language with a sign-in link", async () => {
    const { store, emailStore, email, deps } = setup();
    await expect(activateApplication(deps, form)).resolves.toEqual({ kind: "activated", emailed: true });
    expect(store.activate).toHaveBeenCalledWith(APP, "2026-12-27");
    // The email is recorded (slice 2.3.3), so the screen offers no "Send the email again".
    expect(emailStore.markEmailed).toHaveBeenCalledWith(APP, "activated", null);
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0]).toMatchObject({ to: "juana@example.com", idempotencyKey: `captain-activated/${APP}` });
    expect(email.sent[0].text).toContain("https://skills-pinas.vercel.app/tl/sign-in");
    expect(email.sent[0].html).toContain('lang="tl"');
  });

  it.each([
    [{ ...form, dilgConfirmed: null }, "dilgConfirmed"],
    [{ ...form, dilgConfirmed: "yes" }, "dilgConfirmed"],
    [{ ...form, dilgDate: "" }, "dilgDate"],
    [{ ...form, dilgDate: "2027-02-30" }, "dilgDate"],
    [{ ...form, dilgDate: null }, "dilgDate"],
    [{ ...form, applicationId: "not-an-id" }, "dilgConfirmed"],
    [{ ...form, dilgConfirmed: null, dilgDate: "" }, "dilgConfirmed"],
  ])("refuses a form without the tick or a real date before asking the database (%o)", async (bad, field) => {
    const { store, email, deps } = setup();
    await expect(activateApplication(deps, bad)).resolves.toEqual({ kind: "invalid", field });
    expect(store.activate).not.toHaveBeenCalled();
    expect(email.sent).toHaveLength(0);
  });

  it.each([
    ["bad_date", "bad-date"],
    ["wrong_state", "wrong-state"],
    ["not_found", "not-found"],
    ["captain_taken", "captain-taken"],
  ])("maps the database's %s, and emails nobody", async (outcome, kind) => {
    const { email, deps } = setup({ data: [refusal(outcome)], error: null });
    await expect(activateApplication(deps, form)).resolves.toEqual({ kind });
    expect(email.sent).toHaveLength(0);
  });

  it("fails on a database error, logging its code only", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { email, deps } = setup({ data: null, error: { code: "42501" } });
    await expect(activateApplication(deps, form)).resolves.toEqual({ kind: "failed" });
    expect(log).toHaveBeenCalledWith("admin activate: refused", { code: "42501" });
    expect(email.sent).toHaveLength(0);
  });

  it("fails when the call throws or the answer has an unexpected shape", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const thrown = setup();
    vi.mocked(thrown.store.activate).mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(activateApplication(thrown.deps, form)).resolves.toEqual({ kind: "failed" });
    await expect(activateApplication(setup({ data: [], error: null }).deps, form)).resolves.toEqual({ kind: "failed" });
    await expect(activateApplication(setup({ data: [{ outcome: "maybe" }], error: null }).deps, form)).resolves.toEqual({ kind: "failed" });
  });

  it("stays activated when the email fails, and logs no address", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { email, deps } = setup();
    email.fail = "resend_403";
    await expect(activateApplication(deps, form)).resolves.toEqual({ kind: "activated", emailed: false });
    expect(deps.emailStore.markEmailed).not.toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain("juana@example.com");
    expect(JSON.stringify(log.mock.calls)).not.toContain("Juana");
  });

  it("stays activated when the email can't be written (a bad base address)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { email, deps } = setup();
    await expect(activateApplication({ ...deps, baseUrl: "http://example.com" }, form)).resolves.toEqual({ kind: "activated", emailed: false });
    expect(email.sent).toHaveLength(0);
  });

  it("links the sign-in page in the captain's language", () => {
    expect(captainSignInUrl("https://skillspinas.com", "ceb")).toBe("https://skillspinas.com/ceb/sign-in");
  });
});
