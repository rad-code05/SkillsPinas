// The one place the Content-Security-Policy is built (used by next.config.ts).
//
// Static policy, no nonces: a nonce needs per-request rendering, which would undo
// Cache Components and the prerendered pages. Without nonces, Next's inline
// bootstrap scripts need 'unsafe-inline' (see docs/phases/phase-1.md).
// Third-party hosts are added only where they are used: Clerk only on the pages
// that sign people in (story 1.3), never on public pages.

type Directives = Record<string, readonly string[]>;

export type CspOptions = {
  dev: boolean;
  /** Clerk's Frontend API host (from the publishable key), for sign-in pages only. */
  clerkFrontendApi?: string;
  /** The Supabase origin, on the captain join only: the browser uploads documents there (story 2.2). */
  supabaseOrigin?: string;
};

export function contentSecurityPolicy({ dev, clerkFrontendApi, supabaseOrigin }: CspOptions): string {
  // Clerk's documented list (clerk.com/docs/guides/secure/best-practices/csp-headers),
  // minus telemetry: it is turned off in ClerkProvider.
  const clerk = clerkFrontendApi
    ? {
        script: [`https://${clerkFrontendApi}`, "https://challenges.cloudflare.com", "https://*.protect.clerk.com"],
        // The fraud-protection hosts use ports other than 443, hence :*.
        connect: [`https://${clerkFrontendApi}`, "https://*.protect.clerk.com:*"],
        img: ["https://img.clerk.com"],
        frame: ["https://challenges.cloudflare.com", "https://*.protect.clerk.com"],
      }
    : null;

  const directives: Directives = {
    "default-src": ["'self'"],
    // React uses eval in development only, to rebuild server error stacks.
    "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), ...(clerk?.script ?? [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", ...(clerk?.img ?? [])],
    // next/font self-hosts the fonts, so no font CDN is needed.
    "font-src": ["'self'"],
    "connect-src": ["'self'", ...(clerk?.connect ?? []), ...(supabaseOrigin ? [supabaseOrigin] : [])],
    ...(clerk ? { "frame-src": ["'self'", ...clerk.frame], "worker-src": ["'self'", "blob:"] } : {}),
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
    // Production only: over plain HTTP on a LAN IP (phone testing with `next dev`)
    // the browser would rewrite every asset to https and the page would break.
    ...(dev ? {} : { "upgrade-insecure-requests": [] }),
  };

  return Object.entries(directives)
    .map(([name, sources]) => [name, ...sources].join(" "))
    .join("; ");
}

/**
 * Clerk's Frontend API host, read from the publishable key
 * (`pk_test_` or `pk_live_` + base64 of "<host>$"). Returns undefined for a
 * missing or malformed key, so a bad value can't inject anything into the policy.
 */
export function clerkFrontendApiHost(publishableKey: string | undefined): string | undefined {
  const match = /^pk_(?:test|live)_([A-Za-z0-9+/=_-]+)$/.exec(publishableKey ?? "");
  if (!match) return undefined;
  const decoded = Buffer.from(match[1], "base64").toString("utf8");
  const host = decoded.endsWith("$") ? decoded.slice(0, -1) : "";
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : undefined;
}

/**
 * The origin of the Supabase project URL (scheme, host, port), or undefined for
 * anything that isn't a plain http(s) URL. http is for the local stack (CI builds
 * against it); Vercel builds refuse non-https values (deploy-env.ts).
 */
export function supabaseOrigin(url: string | undefined): string | undefined {
  if (!url || /[\s;,'"]/.test(url)) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.origin : undefined;
  } catch {
    return undefined;
  }
}
