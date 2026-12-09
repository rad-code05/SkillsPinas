// The one place the Content-Security-Policy is built (used by next.config.ts).
//
// Static policy, no nonces: a nonce needs per-request rendering, which would undo
// Cache Components and the prerendered pages. Without nonces, Next's inline
// bootstrap scripts need 'unsafe-inline' (see docs/phases/phase-1.md).
// Add third-party hosts (Clerk, Supabase) only in the story that first uses them.

type Directives = Record<string, readonly string[]>;

export function contentSecurityPolicy({ dev }: { dev: boolean }): string {
  const directives: Directives = {
    "default-src": ["'self'"],
    // React uses eval in development only, to rebuild server error stacks.
    "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    // next/font self-hosts the fonts, so no font CDN is needed.
    "font-src": ["'self'"],
    "connect-src": ["'self'"],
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
