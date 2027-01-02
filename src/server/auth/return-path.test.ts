import { describe, expect, it } from "vitest";
import { decideAdminRequest, isPageLoad, safeReturnPath, signInDestination, staffHome, type AdminRequest } from "./return-path";

describe("safeReturnPath", () => {
  it.each([
    ["/en/admin", "/en/admin"],
    ["/en/admin/", "/en/admin/"],
    ["/en/admin/barangays?page=2", "/en/admin/barangays?page=2"],
    ["/en/admin?probe=1", "/en/admin?probe=1"],
    // The admin may have switched language on the login: the current one wins.
    ["/tl/admin/barangays", "/en/admin/barangays"],
    ["/ceb/admin", "/en/admin"],
  ])("keeps the admin page %s as %s", (raw, expected) => {
    expect(safeReturnPath(raw, "en")).toBe(expected);
  });

  it("keeps encoded slashes inside the admin area (same site, never another host)", () => {
    expect(safeReturnPath("/en/admin/%2F%2Fevil.example", "en")).toBe("/en/admin/%2F%2Fevil.example");
    expect(safeReturnPath("/en/admin/..%2F..%2Fevil", "en")).toBe("/en/admin/..%2F..%2Fevil");
  });

  it("drops the #fragment", () => {
    expect(safeReturnPath("/en/admin/x#top", "en")).toBe("/en/admin/x");
  });

  it.each([
    undefined,
    null,
    ["/en/admin"],
    "",
    "en/admin",
    "//evil.example/en/admin",
    "///evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "https://evil.example/en/admin",
    "http:/en/admin",
    "javascript:alert(1)",
    "/en/admin\t/x",
    "/en/admin\n//evil.example",
    "/en/admin/../../evil",
    "/en/admin/%2e%2e/%2e%2e/login",
    "/en/admin/./login",
    "/en/admin/%2e%2e/%2e%2e/evil",
    "/en/administrator",
    "/en/adminx",
    "/fr/admin",
    "/EN/admin",
    "/admin",
    "/en",
    "/en/admin/login",
    "/en/admin/login/",
    "/tl/admin/login?next=/en/admin",
    "/en/admin/recover",
    "/en/admin/recover/?next=/en/admin",
    `/en/admin/${"x".repeat(600)}`,
    "/en/helpdeskx",
    "/helpdesk",
    "//evil.example/en/helpdesk",
    "/en/helpdesk/../../evil",
  ])("refuses %j", (raw) => {
    expect(safeReturnPath(raw, "en")).toBeNull();
  });
});

describe("safeReturnPath in the helpdesk area (slice P.2.0)", () => {
  it.each([
    ["/en/helpdesk", "/en/helpdesk"],
    ["/ceb/helpdesk/", "/en/helpdesk/"],
    ["/tl/helpdesk?tab=returned", "/en/helpdesk?tab=returned"],
  ])("keeps %s as %s", (raw, expected) => {
    expect(safeReturnPath(raw, "en")).toBe(expected);
  });

  it("has no login or password reset of its own: those paths are plain helpdesk pages", () => {
    expect(safeReturnPath("/en/helpdesk/login", "en")).toBe("/en/helpdesk/login");
  });
});

describe("staffHome", () => {
  it.each([
    [["admin"], "/admin"],
    [["helpdesk"], "/helpdesk"],
    [["helpdesk", "admin"], "/admin"],
    [["user"], null],
    [["worker"], null],
    [[], null],
  ] as const)("%j → %s", (roles, home) => {
    expect(staffHome(roles)).toBe(home);
  });
});

describe("signInDestination", () => {
  it("an admin goes to the page asked for in either staff area, else the console", () => {
    expect(signInDestination(["admin"], "/tl/admin/barangays", "tl")).toBe("/tl/admin/barangays");
    expect(signInDestination(["admin"], "/en/helpdesk", "en")).toBe("/en/helpdesk");
    expect(signInDestination(["admin"], null, "ceb")).toBe("/ceb/admin");
  });

  it("a helpdesk member goes to a helpdesk page asked for, never an admin page: Helpdesk home instead", () => {
    expect(signInDestination(["helpdesk"], "/en/helpdesk?tab=returned", "en")).toBe("/en/helpdesk?tab=returned");
    expect(signInDestination(["helpdesk"], "/en/admin/barangays", "en")).toBe("/en/helpdesk");
    expect(signInDestination(["helpdesk"], null, "tl")).toBe("/tl/helpdesk");
  });

  it("with no staff role known, the page asked for (or the console): that page's own check decides", () => {
    expect(signInDestination(["user"], "/en/helpdesk", "en")).toBe("/en/helpdesk");
    expect(signInDestination([], "/en/admin/barangays?page=2", "en")).toBe("/en/admin/barangays?page=2");
    expect(signInDestination([], null, "tl")).toBe("/tl/admin");
  });
});

describe("decideAdminRequest", () => {
  const base: AdminRequest = { pathname: "/en/admin", search: "", method: "GET", document: true, session: "none", hasMarker: false };

  it("signed out on an admin page: to the login, with the page to come back to", () => {
    expect(decideAdminRequest({ ...base, pathname: "/tl/admin/barangays", search: "?page=2" })).toEqual({
      redirectTo: "/tl/admin/login?next=%2Ftl%2Fadmin%2Fbarangays%3Fpage%3D2",
    });
  });

  it("signed out on a helpdesk page: to the admin login, with the page to come back to (slice P.2.0)", () => {
    expect(decideAdminRequest({ ...base, pathname: "/ceb/helpdesk" })).toEqual({ redirectTo: "/ceb/admin/login?next=%2Fceb%2Fhelpdesk" });
    expect(decideAdminRequest({ ...base, pathname: "/en/helpdesk", hasMarker: true })).toEqual({
      redirectTo: "/en/admin/login?next=%2Fen%2Fhelpdesk&reason=expired",
    });
    expect(decideAdminRequest({ ...base, pathname: "/en/helpdesk", session: "active" })).toEqual({});
    // Not a login or a reset there: a signed-out visit is sent to the login too.
    expect(decideAdminRequest({ ...base, pathname: "/en/helpdesk/recover" }).redirectTo).toMatch(/^\/en\/admin\/login\?next=/);
  });

  it("a session that ended: also says 'Please sign in again' (the login then forgets the marker)", () => {
    expect(decideAdminRequest({ ...base, hasMarker: true })).toEqual({
      redirectTo: "/en/admin/login?next=%2Fen%2Fadmin&reason=expired",
    });
    expect(decideAdminRequest({ ...base, pathname: "/en/admin/login", search: "?reason=expired", hasMarker: true })).toEqual({ marker: "clear" });
  });

  it("a client-side navigation that looks signed out, in a browser that had a session: a full page load instead of 'expired'", () => {
    // The token may only have missed its refresh (Clerk's FAPI unreachable for a
    // minute); only a page load lets Clerk refresh it (handshake).
    expect(decideAdminRequest({ ...base, pathname: "/en/admin/barangays", search: "?page=2", document: false, hasMarker: true })).toEqual({ reload: true });
    expect(decideAdminRequest({ ...base, method: "HEAD", document: false, hasMarker: true })).toEqual({ reload: true });
  });

  it("a client-side navigation with no session and no marker: to the login, as a page load would", () => {
    expect(decideAdminRequest({ ...base, document: false })).toEqual({ redirectTo: "/en/admin/login?next=%2Fen%2Fadmin" });
  });

  it("a pending session on a client-side navigation: to the login, never a reload", () => {
    expect(decideAdminRequest({ ...base, session: "pending", document: false, hasMarker: true })).toEqual({
      redirectTo: "/en/admin/login?next=%2Fen%2Fadmin",
    });
  });

  it("the login and the reset on a client-side navigation: as before, never a reload", () => {
    expect(decideAdminRequest({ ...base, pathname: "/en/admin/login", document: false, hasMarker: true })).toEqual({ marker: "clear" });
    expect(decideAdminRequest({ ...base, pathname: "/en/admin/recover", document: false, hasMarker: true })).toEqual({});
  });

  it("a session with 2-step still to set up goes to the login, never 'expired'", () => {
    expect(decideAdminRequest({ ...base, session: "pending", hasMarker: true })).toEqual({
      redirectTo: "/en/admin/login?next=%2Fen%2Fadmin",
    });
  });

  it("leaves Clerk's handshake parameters out of the return path", () => {
    expect(decideAdminRequest({ ...base, search: "?__clerk_handshake=abc&__clerk_db_jwt=x&probe=1" })).toEqual({
      redirectTo: "/en/admin/login?next=%2Fen%2Fadmin%3Fprobe%3D1",
    });
  });

  it("signed in: nothing to do (the sign-in sets the marker, not the proxy)", () => {
    expect(decideAdminRequest({ ...base, session: "active" })).toEqual({});
    expect(decideAdminRequest({ ...base, session: "active", hasMarker: true })).toEqual({});
    expect(decideAdminRequest({ ...base, pathname: "/en/admin/login", session: "active", hasMarker: true })).toEqual({});
  });

  it("the login with no one signed in forgets the marker (a sign-out lands there)", () => {
    expect(decideAdminRequest({ ...base, pathname: "/en/admin/login", hasMarker: true })).toEqual({ marker: "clear" });
    expect(decideAdminRequest({ ...base, pathname: "/en/admin/login/" })).toEqual({});
    expect(decideAdminRequest({ ...base, pathname: "/en/admin/login", session: "pending", hasMarker: true })).toEqual({});
  });

  it("the password reset opens signed out, pending or signed in, and keeps the marker", () => {
    for (const session of ["none", "pending", "active"] as const) {
      expect(decideAdminRequest({ ...base, pathname: "/en/admin/recover", session, hasMarker: true })).toEqual({});
      expect(decideAdminRequest({ ...base, pathname: "/tl/admin/recover/", search: "?next=%2Ftl%2Fadmin", session })).toEqual({});
    }
  });

  it("a HEAD request is redirected like a GET", () => {
    expect(decideAdminRequest({ ...base, method: "HEAD" })).toEqual({ redirectTo: "/en/admin/login?next=%2Fen%2Fadmin" });
  });

  it("a path too long to return to: the login without one", () => {
    expect(decideAdminRequest({ ...base, pathname: `/en/admin/${"x".repeat(600)}` })).toEqual({ redirectTo: "/en/admin/login" });
  });

  it("leaves Server Actions and other non-page requests to the page's own checks", () => {
    expect(decideAdminRequest({ ...base, method: "POST", hasMarker: true })).toEqual({});
  });

  it("ignores paths outside the admin area", () => {
    expect(decideAdminRequest({ ...base, pathname: "/en/workers" })).toEqual({});
  });
});

// Clerk's own rule (isRequestEligibleForHandshake in @clerk/backend): only these
// requests can get a handshake, so only they can refresh an expired token.
describe("isPageLoad", () => {
  const get = { method: "GET", secFetchDest: null, accept: null };

  it("a page load or an iframe: yes", () => {
    expect(isPageLoad({ ...get, secFetchDest: "document" })).toBe(true);
    expect(isPageLoad({ ...get, secFetchDest: "iframe" })).toBe(true);
  });

  it("Next's client-side navigation (an RSC fetch sends 'empty'): no", () => {
    expect(isPageLoad({ ...get, secFetchDest: "empty", accept: "text/html" })).toBe(false);
  });

  it("without Sec-Fetch-Dest: only a request that accepts HTML", () => {
    expect(isPageLoad({ ...get, accept: "text/html,application/xhtml+xml" })).toBe(true);
    expect(isPageLoad({ ...get, accept: "*/*" })).toBe(false);
    expect(isPageLoad(get)).toBe(false);
  });

  it("only a GET (FAPI's handshake takes GET only)", () => {
    expect(isPageLoad({ ...get, method: "HEAD", secFetchDest: "document" })).toBe(false);
    expect(isPageLoad({ ...get, method: "POST", secFetchDest: "document" })).toBe(false);
  });
});
