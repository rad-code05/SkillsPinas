import { clerkMiddleware } from "@clerk/nextjs/server";
import type { NextFetchEvent, NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

const intlMiddleware = createMiddleware(routing);

// Clerk reads the session only where someone signs in (pages still decide access
// with requireRole()). Public pages skip it: no sign-in cookies or handshake
// redirects for visitors, which also keeps them fast on slow mobile data.
const withClerk = clerkMiddleware((_auth, request) => intlMiddleware(request));

const SIGN_IN_AREA = new RegExp(`^/(${routing.locales.join("|")})/admin(/|$)`);

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  return SIGN_IN_AREA.test(request.nextUrl.pathname) ? withClerk(request, event) : intlMiddleware(request);
}

export const config = {
  // Everything except API routes, Next/Vercel internals and files with a dot.
  matcher: "/((?!api|trpc|_next|_vercel|.*\\..*).*)",
};
