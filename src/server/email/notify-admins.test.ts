import { describe, expect, it, vi } from "vitest";
import { adminApplicationEmail } from "./admin-application";
import { createMemorySender } from "./fake";
import { adminNotifyAddress, notifyAdminsOfApplication } from "./notify-admins";
import type { EmailSender } from "./types";

const NOTICE = { applicationId: "aaaaaaaa-0000-4000-8000-000000000001", barangay: "Lipata", city: "Surigao City", sentAt: "2026-12-20T05:00:00+00:00" };

describe("adminNotifyAddress", () => {
  it.each([
    [{ ADMIN_NOTIFY_EMAIL: "admins@skillspinas.com" }, "admins@skillspinas.com"],
    [{ ADMIN_NOTIFY_EMAIL: "  admins@skillspinas.com " }, "admins@skillspinas.com"],
    [{}, null],
    [{ ADMIN_NOTIFY_EMAIL: "" }, null],
    [{ ADMIN_NOTIFY_EMAIL: "not an email" }, null],
  ])("%o → %s", (env, expected) => {
    expect(adminNotifyAddress(env)).toBe(expected);
  });
});

describe("notifyAdminsOfApplication", () => {
  it("emails the shared address once per send, with the admin sign-in link", async () => {
    const sender = createMemorySender();
    const log = vi.fn();
    const ok = await notifyAdminsOfApplication(NOTICE, { sender, env: { ADMIN_NOTIFY_EMAIL: "admins@example.com" }, baseUrl: "https://skillspinas.example", log });
    expect(ok).toBe(true);
    expect(sender.sent).toHaveLength(1);
    const [message] = sender.sent;
    expect(message?.to).toBe("admins@example.com");
    expect(message?.idempotencyKey).toBe(`application-sent/${NOTICE.applicationId}/${NOTICE.sentAt}`);
    expect(message?.text).toContain("https://skillspinas.example/en/admin/login");
    expect(log).not.toHaveBeenCalled();
  });

  it("sends nothing and logs a code when no address is set", async () => {
    const sender = createMemorySender();
    const log = vi.fn();
    expect(await notifyAdminsOfApplication(NOTICE, { sender, env: {}, baseUrl: "https://x.example", log })).toBe(false);
    expect(sender.sent).toHaveLength(0);
    expect(log).toHaveBeenCalledWith("email: admin notice not sent", { code: "admin_notify_email_missing" });
  });

  it("reports a refused send by its code, never the address", async () => {
    const sender: EmailSender = { send: async () => ({ ok: false, code: "rate_limited" }) };
    const log = vi.fn();
    expect(await notifyAdminsOfApplication(NOTICE, { sender, env: { ADMIN_NOTIFY_EMAIL: "admins@example.com" }, baseUrl: "https://x.example", log })).toBe(false);
    expect(log).toHaveBeenCalledWith("email: admin notice not sent", { code: "rate_limited" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("admins@example.com");
  });

  it("refuses an unsafe link (not https)", async () => {
    const sender = createMemorySender();
    const log = vi.fn();
    expect(await notifyAdminsOfApplication(NOTICE, { sender, env: { ADMIN_NOTIFY_EMAIL: "a@example.com" }, baseUrl: "http://evil.example", log })).toBe(false);
    expect(sender.sent).toHaveLength(0);
  });
});

describe("adminApplicationEmail", () => {
  it.each(["en", "tl", "ceb"] as const)("names the barangay and city only, escaped (%s)", (locale) => {
    const email = adminApplicationEmail({ locale, barangay: "<b>Lipata</b>", city: "Surigao & Co", signInUrl: "https://skillspinas.example/en/admin/login" });
    expect(email.subject).toContain("<b>Lipata</b>");
    expect(email.html).toContain("&lt;b&gt;Lipata&lt;/b&gt;");
    expect(email.html).not.toContain("<b>Lipata</b>");
    expect(email.html).toContain("Surigao &amp; Co");
    expect(email.text).toContain("https://skillspinas.example/en/admin/login");
    expect(email.html).toContain('href="https://skillspinas.example/en/admin/login"');
  });
});
