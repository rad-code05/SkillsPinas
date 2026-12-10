import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { contentSecurityPolicy } from "./src/server/security/csp";

const csp = contentSecurityPolicy({ dev: process.env.NODE_ENV === "development" });

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Security headers. HSTS comes from Vercel. The CSP is static (no nonce), so
  // pages stay prerendered with Cache Components; see src/server/security/csp.ts.
  headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          // Isolates our window from pages it opens or is opened by (no popup sign-in is planned). Not COEP yet:
          // require-corp would block cross-origin resources Clerk needs (story 1.3).
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          // Other sites can't embed our files (fonts are self-hosted, so nothing needs it).
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Reads src/i18n/request.ts (the default path).
const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
