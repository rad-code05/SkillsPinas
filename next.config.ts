import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { clerkFrontendApiHost, contentSecurityPolicy, supabaseOrigin } from "./src/server/security/csp";
import { routing } from "./src/i18n/routing";
import { deploySupabaseEnvProblem } from "./src/server/db/deploy-env";

const dev = process.env.NODE_ENV === "development";
const csp = contentSecurityPolicy({ dev });
// Sign-in pages only: the same policy plus the hosts Clerk needs (story 1.3).
const clerkFrontendApi = clerkFrontendApiHost(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
// A Vercel deploy without the key would ship sign-in pages whose CSP blocks Clerk
// (a "Loading…" that never ends): fail the build instead. CI's plain build has no key on purpose.
if (process.env.VERCEL_ENV && !clerkFrontendApi) {
  throw new Error("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is missing or invalid in this Vercel environment.");
}
// Same for Supabase: a Vercel deploy built with .env.local's local-stack values can't
// reach any database. CI's plain build uses the local stack on purpose (no VERCEL_ENV).
// Preview and production builds only (`vercel dev` sets "development" and may use the local stack).
const vercelBuild = process.env.VERCEL_ENV === "preview" || process.env.VERCEL_ENV === "production";
const supabaseProblem = vercelBuild
  ? deploySupabaseEnvProblem({
      url: process.env.NEXT_PUBLIC_SUPABASE_URL,
      key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    })
  : null;
if (supabaseProblem) throw new Error(supabaseProblem);
const signInCsp = contentSecurityPolicy({ dev, clerkFrontendApi });
// The captain join also uploads proof of office from the browser straight to Supabase Storage (story 2.2).
const joinCsp = contentSecurityPolicy({ dev, clerkFrontendApi, supabaseOrigin: supabaseOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL) });
// Pages that load Clerk: the admin area, the captain join (story 2.2, it signs
// captains up; uploads go to Supabase Storage), the general sign-in and the captain's
// pages (slice 2.2.3). My application uploads too: a returned application's documents
// are sent again there (slice 2.3.3); listed after the captain area, so it wins.
const area = (name: string) => `/:locale(${routing.locales.join("|")})/${name}/:path*`;
const signInAreas = [
  { source: area("admin"), csp: signInCsp },
  { source: area("join"), csp: joinCsp },
  { source: area("sign-in"), csp: signInCsp },
  { source: area("captain"), csp: signInCsp },
  { source: `/:locale(${routing.locales.join("|")})/captain/application`, csp: joinCsp },
];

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
          // Isolates our window from pages it opens or is opened by (no popup sign-in is planned). No COEP:
          // require-corp would make Clerk's script and bot-protection frame depend on CORP/CORS headers we
          // don't control, and nothing here needs cross-origin isolation (decision 2026-12-11).
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          // Other sites can't embed our files (fonts are self-hosted, so nothing needs it).
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      // Listed after the rule above, so their CSP replaces the public one there.
      ...signInAreas.map(({ source, csp: areaCsp }) => ({
        source,
        headers: [
          { key: "Content-Security-Policy", value: areaCsp },
          // Sign-in pages never appear in search results (also set as <meta robots>).
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      })),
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
