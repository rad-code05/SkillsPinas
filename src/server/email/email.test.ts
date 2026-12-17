import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { captainInviteEmail, escapeHtml } from "./captain-invite";
import { appBaseUrl, pickTransport } from "./config";
import { createMemorySender, createOutboxSender, createUnconfiguredSender } from "./fake";
import { createResendSender, type ResendEmails } from "./resend";
import type { EmailMessage } from "./types";

const MESSAGE: EmailMessage = { to: "kap@example.com", subject: "S", html: "<p>h</p>", text: "t", idempotencyKey: "captain-invite/1" };

describe("pickTransport", () => {
  // Built from parts so secret scanners see no key-shaped literal; it only has to match ^re_\w{8,}$.
  const KEY = ["re", "x".repeat(16)].join("_");
  it("uses Resend when asked and fully configured", () => {
    expect(pickTransport({ EMAIL_TRANSPORT: "resend", RESEND_API_KEY: KEY, EMAIL_FROM: "SkillsPinas <invites@skillspinas.com>" })).toEqual({
      kind: "resend",
      apiKey: KEY,
      from: "SkillsPinas <invites@skillspinas.com>",
    });
  });
  it.each([
    [{ EMAIL_TRANSPORT: "resend", EMAIL_FROM: "a@b.co" }],
    [{ EMAIL_TRANSPORT: "resend", RESEND_API_KEY: "nope", EMAIL_FROM: "a@b.co" }],
    [{ EMAIL_TRANSPORT: "resend", RESEND_API_KEY: KEY, EMAIL_FROM: "not an address" }],
    [{ EMAIL_TRANSPORT: "smtp" }],
    [{ VERCEL: "1", VERCEL_ENV: "production" }],
    [{ VERCEL: "1", VERCEL_ENV: "preview" }],
  ])("is unconfigured for %o", (env) => {
    expect(pickTransport(env).kind).toBe("unconfigured");
  });
  it("uses the outbox locally, in CI, and on Vercel only when set on purpose", () => {
    expect(pickTransport({})).toEqual({ kind: "outbox", dir: path.resolve(".outbox") });
    expect(pickTransport({ CI: "true" })).toEqual({ kind: "outbox", dir: path.resolve(".outbox") });
    expect(pickTransport({ VERCEL: "1", VERCEL_ENV: "preview", EMAIL_TRANSPORT: "outbox" })).toEqual({ kind: "outbox", dir: path.join(os.tmpdir(), "skillspinas-outbox") });
    expect(pickTransport({ EMAIL_TRANSPORT: "outbox", EMAIL_OUTBOX_DIR: "/x" })).toEqual({ kind: "outbox", dir: "/x" });
  });
  it("lets production use the outbox only when set on purpose", () => {
    expect(pickTransport({ VERCEL_ENV: "production", EMAIL_TRANSPORT: "outbox" }).kind).toBe("outbox");
  });
});

describe("appBaseUrl", () => {
  it("prefers APP_URL, without a trailing slash", () => {
    expect(appBaseUrl({ APP_URL: "https://skillspinas.com/", VERCEL_URL: "x.vercel.app" })).toBe("https://skillspinas.com");
  });
  it("uses the production address in production and the deployment address on previews", () => {
    expect(appBaseUrl({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "skills-pinas.vercel.app", VERCEL_URL: "d.vercel.app" })).toBe(
      "https://skills-pinas.vercel.app",
    );
    expect(appBaseUrl({ VERCEL_ENV: "preview", VERCEL_URL: "d.vercel.app" })).toBe("https://d.vercel.app");
  });
  it("falls back to the local server", () => {
    expect(appBaseUrl({})).toBe("http://localhost:3000");
    expect(appBaseUrl({ PORT: "3100" })).toBe("http://localhost:3100");
  });
});

describe("createResendSender", () => {
  function emails(answer: Awaited<ReturnType<ResendEmails["send"]>> | Error) {
    const calls: unknown[][] = [];
    const stub = {
      send: async (...args: unknown[]) => {
        calls.push(args);
        if (answer instanceof Error) throw answer;
        return answer;
      },
    } as unknown as ResendEmails;
    return { stub, calls };
  }

  it("sends with the idempotency key and reports success", async () => {
    const { stub, calls } = emails({ data: { id: "e1" }, error: null, headers: null });
    const result = await createResendSender({ from: "SkillsPinas <invites@skillspinas.com>", emails: stub }).send(MESSAGE);
    expect(result).toEqual({ ok: true });
    expect(calls[0]).toEqual([
      { from: "SkillsPinas <invites@skillspinas.com>", to: ["kap@example.com"], subject: "S", html: "<p>h</p>", text: "t" },
      { idempotencyKey: "captain-invite/1" },
    ]);
  });
  it("checks the returned error (Resend doesn't throw) and keeps only its name", async () => {
    const { stub } = emails({ data: null, error: { name: "validation_error", message: "kap@example.com is invalid", statusCode: 422 }, headers: null });
    const result = await createResendSender({ from: "a@b.co", emails: stub }).send(MESSAGE);
    expect(result).toEqual({ ok: false, code: "resend:validation_error" });
    expect(JSON.stringify(result)).not.toContain("kap@");
  });
  it("turns a throw into a failure", async () => {
    const { stub } = emails(new Error("socket hang up"));
    expect(await createResendSender({ from: "a@b.co", emails: stub }).send(MESSAGE)).toEqual({ ok: false, code: "resend:threw" });
  });
});

describe("fakes", () => {
  let dir: string | undefined;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("the memory sender records and can fail", async () => {
    const sender = createMemorySender();
    expect(await sender.send(MESSAGE)).toEqual({ ok: true });
    expect(sender.sent).toEqual([MESSAGE]);
    sender.fail = "test:down";
    expect(await sender.send(MESSAGE)).toEqual({ ok: false, code: "test:down" });
    expect(sender.sent).toHaveLength(1);
  });
  it("the outbox writes one JSON file per message, named without the address", async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "outbox-test-"));
    const target = path.join(dir, "nested");
    expect(await createOutboxSender(target).send(MESSAGE)).toEqual({ ok: true });
    const files = await readdir(target);
    expect(files).toHaveLength(1);
    expect(files[0]).not.toContain("kap");
    expect(JSON.parse(await readFile(path.join(target, files[0]), "utf8"))).toEqual(MESSAGE);
  });
  it("the outbox refuses @fail.invalid addresses and writes nothing", async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "outbox-test-"));
    expect(await createOutboxSender(dir).send({ ...MESSAGE, to: "kap@fail.invalid" })).toEqual({ ok: false, code: "outbox:refused" });
    expect(await readdir(dir)).toEqual([]);
  });
  it("the unconfigured sender always fails", async () => {
    expect(await createUnconfiguredSender().send(MESSAGE)).toEqual({ ok: false, code: "email:not-configured" });
  });
});

describe("captainInviteEmail", () => {
  const base = {
    fullName: "Rene Ancog",
    barangay: "Trinidad",
    city: "Surigao City",
    code: "ABCDEFGHJK",
    joinUrl: "https://skillspinas.com/en/join#code=ABCDEFGHJK",
    expiresAt: new Date("2026-12-24T03:00:00Z"),
  };

  it.each(["en", "tl", "ceb"] as const)("renders in %s with the code, the link and the date", (locale) => {
    const mail = captainInviteEmail({ ...base, locale });
    expect(mail.subject).toContain("Trinidad");
    for (const body of [mail.html, mail.text]) {
      expect(body).toContain("ABCDEFGHJK");
      expect(body).toContain("https://skillspinas.com/en/join#code=ABCDEFGHJK");
      expect(body).toContain("Rene Ancog");
      expect(body).toContain("Surigao City");
      expect(body).toMatch(/24, 2026/);
    }
    expect(mail.html).toContain(`lang="${locale}"`);
    expect(mail.text).not.toMatch(/<[a-z]/i);
  });
  it("uses different words per language", () => {
    const en = captainInviteEmail({ ...base, locale: "en" });
    const tl = captainInviteEmail({ ...base, locale: "tl" });
    const ceb = captainInviteEmail({ ...base, locale: "ceb" });
    expect(new Set([en.subject, tl.subject, ceb.subject]).size).toBe(3);
    expect(tl.html).toContain("Disyembre");
  });
  it("escapes what the admin typed", () => {
    const mail = captainInviteEmail({ ...base, locale: "en", fullName: `<img src=x onerror="alert(1)">&` });
    expect(mail.html).not.toContain("<img");
    expect(mail.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;");
    expect(mail.text).toContain(`<img src=x onerror="alert(1)">&`);
  });
  it("refuses a link that isn't https (or http on localhost)", () => {
    expect(() => captainInviteEmail({ ...base, locale: "en", joinUrl: "javascript:alert(1)" })).toThrow();
    expect(() => captainInviteEmail({ ...base, locale: "en", joinUrl: "http://evil.example/join" })).toThrow();
    expect(captainInviteEmail({ ...base, locale: "en", joinUrl: "http://localhost:3000/en/join#code=X" }).text).toContain("localhost:3000");
  });
  it("escapeHtml covers the five characters", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });
});
