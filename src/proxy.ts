import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import { ADMIN_MARKER, ADMIN_MARKER_CLEAR, decideAdminRequest } from "./server/auth/return-path";

const intlMiddleware = createMiddleware(routing);

// Clerk reads the session only where someone signs in (pages still decide access
// with requireRole()). Public pages skip it: no sign-in cookies or handshake
// redirects for visitors, which also keeps them fast on slow mobile data.
// In the admin area it also sends signed-out visits to the login with the page
// to return to, and tells an ended session apart (decideAdminRequest).
// Pending (2-step not set up yet) counts as signed in here only to tell it apart.
const withClerk = clerkMiddleware(async (auth, request) => {
  const { isAuthenticated, sessionStatus } = await auth({ treatPendingAsSignedOut: false });
  const decision = decideAdminRequest({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    method: request.method,
    document: isPageLoad(request),
    session: !isAuthenticated ? "none" : sessionStatus === "pending" ? "pending" : "active",
    hasMarker: request.cookies.has(ADMIN_MARKER),
  });

  const response = decision.reload
    ? reloadAsPage()
    : decision.redirectTo
      ? signInRedirect(new URL(decision.redirectTo, request.url))
      : intlMiddleware(request);
  if (decision.marker === "clear") response.cookies.set(ADMIN_MARKER, "", ADMIN_MARKER_CLEAR);
  return response;
});

// Clerk's own rule for a request that may get its handshake (a page load): a GET with
// Sec-Fetch-Dest document or iframe, or, without that header, one that accepts HTML.
function isPageLoad(request: NextRequest) {
  const dest = request.headers.get("sec-fetch-dest");
  if (dest) return dest === "document" || dest === "iframe";
  return (request.headers.get("accept") ?? "").startsWith("text/html");
}

// Next's router loads the address as a full page when a client-side navigation gets
// an answer that isn't OK (next/dist/client/components/router-reducer/
// fetch-server-response.js, Next 16.5); e2e admin-session-refresh.spec.ts checks it.
function reloadAsPage() {
  return new NextResponse(null, { status: 401, headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" } });
}

// Depends on this browser's cookies: never stored by a cache, never indexed (like
// the admin pages themselves, next.config.ts).
function signInRedirect(url: URL) {
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

// The admin area and the captain join (story 2.2: the join signs captains up).
const SIGN_IN_AREA = new RegExp(`^/(${routing.locales.join("|")})/(admin|join)(/|$)`);

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  return SIGN_IN_AREA.test(request.nextUrl.pathname) ? withClerk(request, event) : intlMiddleware(request);
}

export const config = {
  // Everything except API routes, Next/Vercel internals and files with a dot.
  matcher: "/((?!api|trpc|_next|_vercel|.*\\..*).*)",
};
