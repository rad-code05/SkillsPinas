import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "./csp";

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
});
