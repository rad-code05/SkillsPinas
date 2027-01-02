import { describe, expect, it, vi } from "vitest";
import { createAuth, type AuthDeps, type SignedInSession } from "./service";
import type { DirectoryUser } from "@/server/users/directory";

class Redirected extends Error {
  constructor(readonly target: string) {
    super(target);
  }
}

const session: SignedInSession = {
  externalId: "user_clerk_1",
  sessionId: "sess_1",
  secondFactorAgeMinutes: 0,
  getToken: async () => "token",
};
const adminUser: DirectoryUser = { id: "u-1", displayName: "Ana Admin", status: "active", roles: ["admin"] };

function fakeDeps(overrides: Partial<AuthDeps> & { user?: DirectoryUser | null } = {}) {
  const { user = adminUser, ...rest } = overrides;
  const deps: AuthDeps = {
    readSession: async () => session,
    readSessionIncludingPending: async () => session,
    readAccount: async () => ({ authenticatorOn: true, hasPhoneNumber: false }),
    endSession: vi.fn(async () => {}),
    directoryFor: () => ({ findByExternalId: async () => user }),
    redirectToLogin: async (role, reason) => {
      throw new Redirected(`${role}:${reason ?? "signed-out"}`);
    },
    redirectToHome: async (home) => {
      throw new Redirected(`home:${home}`);
    },
    logDenied: vi.fn(),
    ...rest,
  };
  return deps;
}

describe("requireRole", () => {
  it("returns the admin by our own id", async () => {
    const { requireRole } = createAuth(fakeDeps());
    await expect(requireRole("admin")).resolves.toEqual({ id: "u-1", displayName: "Ana Admin", roles: ["admin"] });
  });

  it("sends a signed-out (or pending) visitor to the login page without signing anything out", async () => {
    const deps = fakeDeps({ readSession: async () => null });
    await expect(createAuth(deps).requireRole("admin")).rejects.toThrow("admin:signed-out");
    expect(deps.endSession).not.toHaveBeenCalled();
  });

  it("signs out and explains when the account isn't an admin", async () => {
    const deps = fakeDeps({ user: { ...adminUser, roles: ["user"] } });
    await expect(createAuth(deps).requireRole("admin")).rejects.toThrow("admin:not-allowed");
    expect(deps.endSession).toHaveBeenCalledWith("sess_1");
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: "u-1", role: "admin", reason: "missing-role" });
  });

  it("refuses a non-admin without asking the sign-in provider about the account", async () => {
    const readAccount = vi.fn(async () => ({ authenticatorOn: true, hasPhoneNumber: false }));
    const deps = fakeDeps({ user: { ...adminUser, roles: ["user"] }, readAccount });
    await expect(createAuth(deps).requireRole("admin")).rejects.toThrow("admin:not-allowed");
    expect(readAccount).not.toHaveBeenCalled();
  });

  it("signs out a Clerk account that has no user in our database", async () => {
    const deps = fakeDeps({ user: null });
    await expect(createAuth(deps).requireRole("admin")).rejects.toThrow("admin:not-allowed");
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: null, role: "admin", reason: "unknown-user" });
  });

  it("signs out an admin account with a phone number", async () => {
    const deps = fakeDeps({ readAccount: async () => ({ authenticatorOn: true, hasPhoneNumber: true }) });
    await expect(createAuth(deps).requireRole("admin")).rejects.toThrow("admin:not-allowed");
    expect(deps.endSession).toHaveBeenCalledOnce();
  });

  // Another admin removed the authenticator (runbook admin-2fa-reset): a session
  // opened before that, still with a verified second factor, is ended at the next
  // page, and the admin sets up an authenticator again at the next sign-in.
  it("signs out an admin whose authenticator was removed, even with a verified second factor", async () => {
    const deps = fakeDeps({ readAccount: async () => ({ authenticatorOn: false, hasPhoneNumber: false }) });
    await expect(createAuth(deps).requireRole("admin")).rejects.toThrow("admin:not-allowed");
    expect(deps.endSession).toHaveBeenCalledWith("sess_1");
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: "u-1", role: "admin", reason: "no-authenticator" });
  });

  // Slice P.2.0: a staff member signed in properly is sent to their own home, not
  // signed out, when they open another role's page (a typed or old link).
  it("sends a helpdesk member who opens an admin page to Helpdesk home, keeping the session", async () => {
    const deps = fakeDeps({ user: { ...adminUser, roles: ["helpdesk"] } });
    await expect(createAuth(deps).requireRole("admin")).rejects.toThrow("home:/helpdesk");
    expect(deps.endSession).not.toHaveBeenCalled();
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: "u-1", role: "admin", reason: "missing-role" });
  });

  it("still signs out a disabled helpdesk member who opens an admin page", async () => {
    const deps = fakeDeps({ user: { ...adminUser, roles: ["helpdesk"], status: "disabled" } });
    await expect(createAuth(deps).requireRole("admin")).rejects.toThrow("admin:not-allowed");
    expect(deps.endSession).toHaveBeenCalledWith("sess_1");
  });

  it("lets in any of several roles: the helpdesk pages open for a helpdesk member and for an admin", async () => {
    const helpdesk = fakeDeps({ user: { ...adminUser, roles: ["helpdesk"] } });
    await expect(createAuth(helpdesk).requireRole(["helpdesk", "admin"])).resolves.toMatchObject({ roles: ["helpdesk"] });
    await expect(createAuth(fakeDeps()).requireRole(["helpdesk", "admin"])).resolves.toMatchObject({ roles: ["admin"] });
    const user = fakeDeps({ user: { ...adminUser, roles: ["user"] } });
    await expect(createAuth(user).requireRole(["helpdesk", "admin"])).rejects.toThrow("helpdesk:not-allowed");
    expect(user.endSession).toHaveBeenCalledWith("sess_1");
  });

  it("holds a helpdesk member to the authenticator-only rules, like an admin", async () => {
    const deps = fakeDeps({
      user: { ...adminUser, roles: ["helpdesk"] },
      readAccount: async () => ({ authenticatorOn: true, hasPhoneNumber: true }),
    });
    await expect(createAuth(deps).requireRole(["helpdesk", "admin"])).rejects.toThrow("helpdesk:not-allowed");
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: "u-1", role: "helpdesk", reason: "sms-not-allowed" });
  });

  it("never logs names, emails or provider ids", async () => {
    const deps = fakeDeps({ user: { ...adminUser, roles: [] } });
    await expect(createAuth(deps).requireRole("admin")).rejects.toThrow();
    const logged = JSON.stringify(vi.mocked(deps.logDenied).mock.calls);
    expect(logged).not.toContain("Ana");
    expect(logged).not.toContain("user_clerk_1");
  });
});

describe("getCurrentUser", () => {
  it("is null when signed out", async () => {
    await expect(createAuth(fakeDeps({ readSession: async () => null })).getCurrentUser()).resolves.toBeNull();
  });

  it("is null for a disabled user", async () => {
    await expect(createAuth(fakeDeps({ user: { ...adminUser, status: "disabled" } })).getCurrentUser()).resolves.toBeNull();
  });

  it("returns our user and roles", async () => {
    await expect(createAuth(fakeDeps()).getCurrentUser()).resolves.toEqual({ id: "u-1", displayName: "Ana Admin", roles: ["admin"] });
  });
});

describe("mayHaveRole", () => {
  it("says yes for an active admin and keeps the session", async () => {
    const deps = fakeDeps();
    await expect(createAuth(deps).mayHaveRole("admin")).resolves.toBe(true);
    expect(deps.endSession).not.toHaveBeenCalled();
  });

  it("refuses a non-admin, ends the pending session and logs only our id", async () => {
    const deps = fakeDeps({ user: { ...adminUser, roles: ["user"] } });
    await expect(createAuth(deps).mayHaveRole("admin")).resolves.toBe(false);
    expect(deps.endSession).toHaveBeenCalledWith("sess_1");
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: "u-1", role: "admin", reason: "missing-role" });
  });

  it("refuses a disabled admin", async () => {
    const deps = fakeDeps({ user: { ...adminUser, status: "disabled" } });
    await expect(createAuth(deps).mayHaveRole("admin")).resolves.toBe(false);
    expect(deps.endSession).toHaveBeenCalled();
  });

  it("says yes for a helpdesk member when the staff sign-in asks for either staff role (slice P.2.0)", async () => {
    const deps = fakeDeps({ user: { ...adminUser, roles: ["helpdesk"] } });
    await expect(createAuth(deps).mayHaveRole(["admin", "helpdesk"])).resolves.toBe(true);
    await expect(createAuth(fakeDeps({ user: { ...adminUser, roles: ["worker"] } })).mayHaveRole(["admin", "helpdesk"])).resolves.toBe(false);
  });

  it("refuses an account we don't know", async () => {
    const deps = fakeDeps({ user: null });
    await expect(createAuth(deps).mayHaveRole("admin")).resolves.toBe(false);
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: null, role: "admin", reason: "unknown-or-disabled-user" });
  });

  it("still refuses when ending the session fails, and logs that", async () => {
    const deps = fakeDeps({
      user: { ...adminUser, roles: ["user"] },
      endSession: vi.fn(async () => {
        throw new Error("clerk down");
      }),
    });
    await expect(createAuth(deps).mayHaveRole("admin")).resolves.toBe(false);
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: "u-1", role: "admin", reason: "end-session-failed" });
  });

  it("says no without a session", async () => {
    const deps = fakeDeps({ readSessionIncludingPending: async () => null });
    await expect(createAuth(deps).mayHaveRole("admin")).resolves.toBe(false);
    expect(deps.endSession).not.toHaveBeenCalled();
  });
});
