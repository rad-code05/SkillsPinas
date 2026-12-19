// Where the admin goes after signing in, and what the proxy does with a request in
// the admin area. Pure (no Clerk, no Next): the proxy and the login page call these.

import { routing, type Locale } from "@/i18n/routing";

/** Query parameter on the login page holding the admin page that was asked for. */
export const RETURN_PARAM = "next";

/**
 * First-party marker: "this browser had a signed-in admin session". It tells an
 * expired session from a visitor who never signed in (Clerk can't: both arrive
 * with no session). Holds no personal data. Set by the sign-in just before it
 * leaves the login, cleared by the Sign out button (admin-marker.ts), so a normal
 * sign-out never shows "Please sign in again"; the proxy only reads it (and clears
 * it on the login when no one is signed in).
 */
export const ADMIN_MARKER = "sp_admin";
/** Same path as when set, or the browser keeps the old one. */
export const ADMIN_MARKER_CLEAR = { path: "/", maxAge: 0 } as const;

const BASE = "https://return-path.invalid";
const ADMIN_AREA = new RegExp(`^/(${routing.locales.join("|")})/admin(?=/|$)`);
const LOGIN = /^\/login\/?$/;
// The admin password reset: open to signed-out visitors, like the login.
const RECOVER = /^\/recover\/?$/;
// Rejected before parsing: the URL parser would quietly drop or rewrite these.
const UNSAFE = /[\\\u0000-\u001f\u007f]/;

/**
 * The admin page to return to after signing in, in the current language, or null
 * (then the console). Only a same-site path under /{locale}/admin, never the login
 * page or the password reset: anything else (other sites, "//host", "\", schemes, odd encodings
 * that normalise outside the admin area) is refused. No open redirect.
 */
export function safeReturnPath(raw: unknown, locale: Locale): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 512) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || UNSAFE.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return null;
  }
  if (url.origin !== BASE) return null;
  const match = ADMIN_AREA.exec(url.pathname);
  if (!match) return null;
  const rest = url.pathname.slice(match[0].length);
  if (LOGIN.test(rest) || RECOVER.test(rest)) return null;
  return `/${locale}/admin${rest}${url.search}`;
}

export type AdminRequest = {
  pathname: string;
  search: string;
  method: string;
  /**
   * A page load (isPageLoad below), as Clerk tells them apart: only a page
   * load can refresh an expired session token (Clerk's handshake redirect). A
   * client-side navigation (Next's RSC fetch) with an expired token arrives as
   * signed out.
   */
  document: boolean;
  /** "pending" = password accepted, a task such as "set up 2-step" left. */
  session: "none" | "pending" | "active";
  hasMarker: boolean;
};

export type AdminRequestDecision = {
  /** Send the browser here instead (a path with query). */
  redirectTo?: string;
  marker?: "clear";
  /** Answer so that Next's router loads the same address as a full page (see below). */
  reload?: true;
};

/**
 * Proxy rules for /{locale}/admin/*. A navigation convenience, not the gate:
 * requireRole() and row-level security decide access.
 * - Signed in: nothing to do. (The proxy never sets the marker: Clerk refreshes
 *   the page while signing out, and that request still carries the session.)
 * - Not signed in on an admin page: to the login, with the page to come back to,
 *   and "Please sign in again" if this browser had a session (it expired or was ended).
 * - The same on a client-side navigation in a browser that had a session: a full
 *   page load first. The session may be alive with only its 60-second token not
 *   refreshed (Clerk's FAPI unreachable for a minute: patchy mobile data, or the
 *   shared dev instance in CI, which made a long e2e test flaky). The page load
 *   lets Clerk refresh it; if the session really ended, that load gets "expired".
 * - Not signed in on the login: forget the marker (also how a sign-out clears it).
 * - The password reset is for signed-out admins: always let it through (it sends a
 *   signed-in one on to the console itself).
 */
export function decideAdminRequest(req: AdminRequest): AdminRequestDecision {
  const match = ADMIN_AREA.exec(req.pathname);
  if (!match) return {};
  const locale = match[1] as Locale;
  const rest = req.pathname.slice(match[0].length);
  const onLogin = LOGIN.test(rest);

  if (req.session === "active" || RECOVER.test(rest)) return {};
  if (onLogin) return req.session === "none" && req.hasMarker ? { marker: "clear" } : {};
  // Server Actions and other non-page requests: the page's own checks answer them.
  if (req.method !== "GET" && req.method !== "HEAD") return {};
  if (req.session === "none" && req.hasMarker && !req.document) return { reload: true };

  const query = new URLSearchParams();
  const back = safeReturnPath(`${req.pathname}${withoutClerkParams(req.search)}`, locale);
  if (back) query.set(RETURN_PARAM, back);
  // The marker stays until the login itself is requested (it clears it there): if
  // this redirect is lost (e.g. a failed fetch, then a full reload), the next one
  // still knows.
  if (req.session === "none" && req.hasMarker) query.set("reason", "expired");
  const qs = query.toString();
  return { redirectTo: `/${locale}/admin/login${qs ? `?${qs}` : ""}` };
}

/**
 * A request that can get Clerk's handshake, the only way an expired session token is
 * refreshed on the server: Clerk's own rule (isRequestEligibleForHandshake in
 * @clerk/backend 3.37): a GET with Sec-Fetch-Dest document or iframe, or, without that
 * header, one that accepts HTML. Next's client-side navigations send "empty".
 */
export function isPageLoad(req: { method: string; secFetchDest: string | null; accept: string | null }): boolean {
  if (req.method !== "GET") return false;
  if (req.secFetchDest) return req.secFetchDest === "document" || req.secFetchDest === "iframe";
  return (req.accept ?? "").startsWith("text/html");
}

// Clerk's own handshake / dev-browser parameters never belong in a return path.
function withoutClerkParams(search: string): string {
  const params = new URLSearchParams(search);
  for (const key of [...params.keys()]) if (key.startsWith("__clerk")) params.delete(key);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}
