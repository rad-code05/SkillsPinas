import { describe, expect, it } from "vitest";
import { clerkFrontendApiHost, contentSecurityPolicy, supabaseOrigin } from "./csp";

describe("contentSecurityPolicy", () => {
  // Pinned on purpose: any loosening of the production policy must show up in review.
  it("builds the exact production policy", () => {
    expect(contentSecurityPolicy({ dev: false })).toBe(
      "default-src 'self'; " +
        "script-src 'self' 'unsafe-inline'; " +
        "style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: blob:; " +
        "font-src 'self'; " +
        "connect-src 'self'; " +
        "object-src 'none'; " +
        "base-uri 'self'; " +
        "form-action 'self'; " +
        "frame-ancestors 'none'; " +
        "upgrade-insecure-requests",
    );
  });

  it("never allows eval in production", () => {
    expect(contentSecurityPolicy({ dev: false })).not.toContain("unsafe-eval");
  });

  it("allows eval for scripts only in development", () => {
    const dev = contentSecurityPolicy({ dev: true });
    expect(dev).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval';");
    expect(dev.match(/unsafe-eval/g)).toHaveLength(1);
  });

  it("leaves out upgrade-insecure-requests in development, so phones on the LAN can load assets", () => {
    expect(contentSecurityPolicy({ dev: true })).not.toContain("upgrade-insecure-requests");
  });

  // Sign-in pages only (story 1.3): exactly Clerk's documented hosts, nothing else.
  it("builds the exact sign-in policy with Clerk's hosts", () => {
    expect(contentSecurityPolicy({ dev: false, clerkFrontendApi: "careful-iguana-9441.clerk.accounts.dev" })).toBe(
      "default-src 'self'; " +
        "script-src 'self' 'unsafe-inline' https://careful-iguana-9441.clerk.accounts.dev https://challenges.cloudflare.com https://*.protect.clerk.com; " +
        "style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: blob: https://img.clerk.com; " +
        "font-src 'self'; " +
        "connect-src 'self' https://careful-iguana-9441.clerk.accounts.dev https://*.protect.clerk.com:*; " +
        "frame-src 'self' https://challenges.cloudflare.com https://*.protect.clerk.com; " +
        "worker-src 'self' blob:; " +
        "object-src 'none'; " +
        "base-uri 'self'; " +
        "form-action 'self'; " +
        "frame-ancestors 'none'; " +
        "upgrade-insecure-requests",
    );
  });
});

describe("the captain join's policy (story 2.2)", () => {
  it("adds only the Supabase host to connect-src, for the browser's direct upload", () => {
    const join = contentSecurityPolicy({
      dev: false,
      clerkFrontendApi: "careful-iguana-9441.clerk.accounts.dev",
      supabaseOrigin: "https://abcdefghijklmnop.supabase.co",
    });
    const signIn = contentSecurityPolicy({ dev: false, clerkFrontendApi: "careful-iguana-9441.clerk.accounts.dev" });
    expect(join).toBe(
      signIn.replace(
        "connect-src 'self' https://careful-iguana-9441.clerk.accounts.dev https://*.protect.clerk.com:*;",
        "connect-src 'self' https://careful-iguana-9441.clerk.accounts.dev https://*.protect.clerk.com:* https://abcdefghijklmnop.supabase.co;",
      ),
    );
    expect(join).not.toBe(signIn);
  });
});

describe("supabaseOrigin", () => {
  it("keeps only the origin of the project URL", () => {
    expect(supabaseOrigin("https://abcdefghijklmnop.supabase.co")).toBe("https://abcdefghijklmnop.supabase.co");
    expect(supabaseOrigin("https://abcdefghijklmnop.supabase.co/rest/v1/")).toBe("https://abcdefghijklmnop.supabase.co");
    expect(supabaseOrigin("http://127.0.0.1:55321")).toBe("http://127.0.0.1:55321");
  });

  it.each([undefined, "", "not a url", "ftp://x.supabase.co", "https://x.supabase.co; script-src *", "javascript:alert(1)"])(
    "returns undefined for %j, so nothing odd reaches the policy",
    (value) => {
      expect(supabaseOrigin(value)).toBeUndefined();
    },
  );
});

describe("clerkFrontendApiHost", () => {
  const key = (host: string, prefix = "pk_test_") => prefix + Buffer.from(`${host}$`).toString("base64");

  it("reads the Frontend API host from a development or production key", () => {
    expect(clerkFrontendApiHost(key("careful-iguana-9441.clerk.accounts.dev"))).toBe("careful-iguana-9441.clerk.accounts.dev");
    expect(clerkFrontendApiHost(key("clerk.skillspinas.ph", "pk_live_"))).toBe("clerk.skillspinas.ph");
  });

  it.each([
    undefined,
    "",
    "sk_test_abc",
    key("evil.example 'unsafe-eval'"),
    key("evil.example; script-src *"),
    "pk_test_" + Buffer.from("no-dollar.example").toString("base64"),
  ])("returns nothing for a missing or unsafe key %j", (value) => {
    expect(clerkFrontendApiHost(value)).toBeUndefined();
  });
});

describe("the admin pages' policy (slice 2.3.1)", () => {
  it("lets no Supabase host in: proof files come through our own server", async () => {
    const { default: config } = await import("../../../next.config");
    const rules = await config.headers!();
    const admin = rules.find((r) => r.source.endsWith("/admin/:path*"));
    const csp = admin?.headers.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).not.toMatch(/supabase|127\.0\.0\.1|localhost/);
    expect(csp).toContain("object-src 'none'");
  });
});
