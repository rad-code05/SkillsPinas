// Checked by next.config.ts on every Vercel build, so a deploy can't ship with the
// local Supabase stack's values (the 2026-12-16 bug: production called 127.0.0.1 and
// the admin sign-in stopped before the authenticator QR code). Pure, no I/O.

// Every local stack made by the Supabase CLI has this same publishable key: public and
// not a secret, hence the one gitleaks exception in the repo.
export const LOCAL_STACK_PUBLISHABLE_KEY = "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH"; // gitleaks:allow

function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "0.0.0.0" ||
    host === "[::1]" ||
    /^127(\.\d{1,3}){3}$/.test(host)
  );
}

/** Why these Supabase values can't be deployed, or null when they can. */
export function deploySupabaseEnvProblem(env: { url: string | undefined; key: string | undefined }): string | null {
  let url: URL | null = null;
  try {
    url = env.url ? new URL(env.url) : null;
  } catch {
    url = null;
  }
  if (!url || url.protocol !== "https:") {
    return "NEXT_PUBLIC_SUPABASE_URL is missing or not an https address in this Vercel environment.";
  }
  if (isLocalHost(url.hostname)) {
    return "NEXT_PUBLIC_SUPABASE_URL points at this machine (the local stack), not the hosted project.";
  }
  // Only hosted projects; a custom Supabase domain would need adding here.
  if (!url.hostname.toLowerCase().endsWith(".supabase.co")) {
    return "NEXT_PUBLIC_SUPABASE_URL is not a hosted Supabase project (https://<ref>.supabase.co).";
  }
  const key = env.key ?? "";
  if (key.startsWith("sb_secret_")) {
    return "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY holds a secret key: NEXT_PUBLIC_ values reach every browser. Rotate that key in Supabase.";
  }
  if (key === LOCAL_STACK_PUBLISHABLE_KEY) {
    return "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is the local stack's key, not the hosted project's.";
  }
  if (key.startsWith("eyJ")) {
    return "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY holds a legacy JWT key (it may be the service_role secret): use the sb_publishable_ key.";
  }
  if (!key.startsWith("sb_publishable_")) {
    return "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing or not a publishable key (sb_publishable_…).";
  }
  return null;
}
