import { describe, expect, it, vi } from "vitest";
import { sendForChecking, type SendDeps } from "./send-for-checking";

const APP = "aaaaaaaa-0000-4000-8000-000000000001";
const SENT_AT = "2026-12-20T05:00:00+00:00";
const sentRow = (outcome: string) => ({ outcome, kinds: null, application_id: APP, barangay_name: "Lipata", city_name: "Surigao City", sent_at: SENT_AT });
const refused = (outcome: string, kinds: string[] | null = null) => ({ outcome, kinds, application_id: null, barangay_name: null, city_name: null, sent_at: null });

function deps(data: unknown, error: { code?: string; hint?: string } | null = null, emailed = true) {
  const log = vi.fn();
  const notifyAdmins = vi.fn(async () => emailed);
  const submit = vi.fn(async () => ({ data, error }));
  return { deps: { store: { submit }, notifyAdmins, log } satisfies SendDeps, log, notifyAdmins, submit };
}

describe("sendForChecking", () => {
  it("sends, then emails the admins with the barangay only", async () => {
    const d = deps([sentRow("sent")]);
    await expect(sendForChecking({ attested: true }, d.deps)).resolves.toEqual({ kind: "sent", sentAt: SENT_AT });
    expect(d.submit).toHaveBeenCalledWith(true);
    expect(d.notifyAdmins).toHaveBeenCalledWith({ applicationId: APP, barangay: "Lipata", city: "Surigao City", sentAt: SENT_AT });
    expect(d.log).toHaveBeenCalledWith("join: application sent for checking", { outcome: "sent", email: "sent" });
  });

  it("emails again on a retry (already sent): the idempotency key stops a second copy", async () => {
    const d = deps([sentRow("already_sent")]);
    await expect(sendForChecking({ attested: true }, d.deps)).resolves.toEqual({ kind: "sent", sentAt: SENT_AT });
    expect(d.notifyAdmins).toHaveBeenCalledOnce();
  });

  it("is still sent when the email fails, and logs that it failed", async () => {
    const d = deps([sentRow("sent")], null, false);
    await expect(sendForChecking({ attested: true }, d.deps)).resolves.toEqual({ kind: "sent", sentAt: SENT_AT });
    expect(d.log).toHaveBeenCalledWith("join: application sent for checking", { outcome: "sent", email: "failed" });
  });

  it("treats a throwing notifier as a failed email", async () => {
    const d = deps([sentRow("sent")]);
    d.notifyAdmins.mockRejectedValueOnce(new Error("boom"));
    await expect(sendForChecking({ attested: true }, d.deps)).resolves.toEqual({ kind: "sent", sentAt: SENT_AT });
  });

  it("refuses an unticked box before the database", async () => {
    const d = deps([sentRow("sent")]);
    await expect(sendForChecking({ attested: false }, d.deps)).resolves.toEqual({ kind: "not-attested" });
    expect(d.submit).not.toHaveBeenCalled();
  });

  it.each([[undefined], [null], [{}], [{ attested: "yes" }], ["true"]])("refuses bad input %o", async (raw) => {
    const d = deps([sentRow("sent")]);
    await expect(sendForChecking(raw, d.deps)).resolves.toEqual({ kind: "invalid" });
    expect(d.submit).not.toHaveBeenCalled();
  });

  it.each([
    ["not_open", { kind: "not-open" }],
    ["not_attested", { kind: "not-attested" }],
    ["id_missing", { kind: "id-missing" }],
  ])("maps %s", async (outcome, expected) => {
    const d = deps([refused(outcome)]);
    await expect(sendForChecking({ attested: true }, d.deps)).resolves.toEqual(expected);
    expect(d.notifyAdmins).not.toHaveBeenCalled();
  });

  it("names the documents to upload again", async () => {
    const d = deps([refused("files_expired", ["id", "oath"])]);
    await expect(sendForChecking({ attested: true }, d.deps)).resolves.toEqual({ kind: "files-expired", kinds: ["id", "oath"] });
  });

  it("names the returned application's documents that still need a new file (slice 2.3.3)", async () => {
    const d = deps([refused("not_replaced", ["id"])]);
    await expect(sendForChecking({ attested: true }, d.deps)).resolves.toEqual({ kind: "not-replaced", kinds: ["id"] });
    expect(d.notifyAdmins).not.toHaveBeenCalled();
  });

  it("tells a session that ended (42501, hint session_required) apart from a failure", async () => {
    const d = deps(null, { code: "42501", hint: "session_required" });
    await expect(sendForChecking({ attested: true }, d.deps)).resolves.toEqual({ kind: "signed-out" });
    expect(d.log).not.toHaveBeenCalled();
  });

  it("treats a bare 42501 (a missing grant) as a failure, not a sign-out, and logs it", async () => {
    const d = deps(null, { code: "42501" });
    await expect(sendForChecking({ attested: true }, d.deps)).resolves.toEqual({ kind: "failed" });
    expect(d.log).toHaveBeenCalledWith("join: send for checking failed", { code: "42501" });
  });

  it("logs other database errors by code only", async () => {
    const d = deps(null, { code: "XX000" });
    await expect(sendForChecking({ attested: true }, d.deps)).resolves.toEqual({ kind: "failed" });
    expect(d.log).toHaveBeenCalledWith("join: send for checking failed", { code: "XX000" });
  });

  it("fails on a throwing store, logging the error's name only", async () => {
    const d = deps(null);
    d.submit.mockRejectedValueOnce(new TypeError("fetch failed: https://secret"));
    await expect(sendForChecking({ attested: true }, d.deps)).resolves.toEqual({ kind: "failed" });
    expect(d.log).toHaveBeenCalledWith("join: send for checking failed", { error: "TypeError" });
  });

  it.each([[[]], [null], [[{ outcome: "weird" }]], [[{ ...sentRow("sent"), sent_at: null }]]])("fails on an unexpected result %o", async (data) => {
    const d = deps(data);
    await expect(sendForChecking({ attested: true }, d.deps)).resolves.toEqual({ kind: "failed" });
    expect(d.notifyAdmins).not.toHaveBeenCalled();
  });
});
