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
    readOwnApplication: async () => null,
    redirectToLogin: async (role, reason) => {
      throw new Redirected(`${role}:${reason ?? "signed-out"}`);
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
    const deps = fakeDeps({ user: { ...adminUser, roles: ["resident"] } });
    await expect(createAuth(deps).requireRole("admin")).rejects.toThrow("admin:not-allowed");
    expect(deps.endSession).toHaveBeenCalledWith("sess_1");
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: "u-1", role: "admin", reason: "missing-role" });
  });

  it("refuses a non-admin without asking the sign-in provider about the account", async () => {
    const readAccount = vi.fn(async () => ({ authenticatorOn: true, hasPhoneNumber: false }));
    const deps = fakeDeps({ user: { ...adminUser, roles: ["resident"] }, readAccount });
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
    const deps = fakeDeps({ user: { ...adminUser, roles: ["resident"] } });
    await expect(createAuth(deps).mayHaveRole("admin")).resolves.toBe(false);
    expect(deps.endSession).toHaveBeenCalledWith("sess_1");
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: "u-1", role: "admin", reason: "missing-role" });
  });

  it("refuses a disabled admin", async () => {
    const deps = fakeDeps({ user: { ...adminUser, status: "disabled" } });
    await expect(createAuth(deps).mayHaveRole("admin")).resolves.toBe(false);
    expect(deps.endSession).toHaveBeenCalled();
  });

  it("refuses an account we don't know", async () => {
    const deps = fakeDeps({ user: null });
    await expect(createAuth(deps).mayHaveRole("admin")).resolves.toBe(false);
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: null, role: "admin", reason: "unknown-or-disabled-user" });
  });

  it("still refuses when ending the session fails, and logs that", async () => {
    const deps = fakeDeps({
      user: { ...adminUser, roles: ["resident"] },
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

describe("getApplicant", () => {
  const applicant: DirectoryUser = { id: "u-2", displayName: "Juana Captain", status: "active", roles: [] };

  it("returns the applicant with their application status", async () => {
    const readOwnApplication = vi.fn(async () => ({ status: "unfinished" as const }));
    const { getApplicant } = createAuth(fakeDeps({ user: applicant, readOwnApplication }));
    await expect(getApplicant()).resolves.toEqual({ id: "u-2", displayName: "Juana Captain", roles: [], applicationStatus: "unfinished" });
    // By our user id: RLS would also show an admin everyone's applications.
    expect(readOwnApplication).toHaveBeenCalledWith(expect.anything(), "u-2");
  });

  it("is null when signed out, unknown, holding a role, without an application or 2-step", async () => {
    const open = async () => ({ status: "unfinished" as const });
    for (const deps of [
      fakeDeps({ readSession: async () => null, readOwnApplication: open }),
      fakeDeps({ user: null, readOwnApplication: open }),
      fakeDeps({ user: adminUser, readOwnApplication: open }),
      fakeDeps({ user: applicant }),
      fakeDeps({ user: applicant, readOwnApplication: open, readSession: async () => ({ ...session, secondFactorAgeMinutes: null }) }),
      fakeDeps({ user: applicant, readOwnApplication: open, readAccount: async () => ({ authenticatorOn: true, hasPhoneNumber: true }) }),
      fakeDeps({ user: applicant, readOwnApplication: open, readAccount: async () => ({ authenticatorOn: false, hasPhoneNumber: false }) }),
    ]) {
      await expect(createAuth(deps).getApplicant()).resolves.toBeNull();
    }
  });
});

describe("sessionState", () => {
  it("tells none, pending, unverified and verified apart", async () => {
    const none = createAuth(fakeDeps({ readSession: async () => null, readSessionIncludingPending: async () => null }));
    await expect(none.sessionState()).resolves.toBe("none");
    const pending = createAuth(fakeDeps({ readSession: async () => null }));
    await expect(pending.sessionState()).resolves.toBe("pending");
    const unverified = createAuth(fakeDeps({ readSession: async () => ({ ...session, secondFactorAgeMinutes: null }) }));
    await expect(unverified.sessionState()).resolves.toBe("unverified");
    await expect(createAuth(fakeDeps()).sessionState()).resolves.toBe("verified");
  });
});

describe("checkApplicantAccount", () => {
  const applicantUser: DirectoryUser = { id: "u-2", displayName: "Elmer", status: "active", roles: [] };

  it("lets an account that claimed its invite (no role) go on to 2-step setup", async () => {
    const deps = fakeDeps({ user: applicantUser, readSession: async () => null });
    await expect(createAuth(deps).checkApplicantAccount()).resolves.toBe("allowed");
    expect(deps.endSession).not.toHaveBeenCalled();
  });

  it("asks an account with no user of ours (the claim never ran) for its invite code", async () => {
    const deps = fakeDeps({ user: null });
    await expect(createAuth(deps).checkApplicantAccount()).resolves.toBe("needs-invite");
    expect(deps.endSession).not.toHaveBeenCalled();
  });

  it("refuses and signs out an admin or a disabled user, logging our id only", async () => {
    const admin = fakeDeps();
    await expect(createAuth(admin).checkApplicantAccount()).resolves.toBe("refused");
    expect(admin.endSession).toHaveBeenCalledWith("sess_1");
    expect(admin.logDenied).toHaveBeenCalledWith({ userId: "u-1", role: "applicant", reason: "has-role" });
    const disabled = fakeDeps({ user: { ...applicantUser, status: "disabled" } });
    await expect(createAuth(disabled).checkApplicantAccount()).resolves.toBe("refused");
    expect(disabled.logDenied).toHaveBeenCalledWith({ userId: "u-2", role: "applicant", reason: "disabled" });
  });

  it("still refuses when ending the session fails, and logs that", async () => {
    const deps = fakeDeps({ endSession: vi.fn(async () => Promise.reject(new Error("clerk down"))) });
    await expect(createAuth(deps).checkApplicantAccount()).resolves.toBe("refused");
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: "u-1", role: "applicant", reason: "end-session-failed" });
  });

  it("reports a missing session", async () => {
    const deps = fakeDeps({ readSessionIncludingPending: async () => null });
    await expect(createAuth(deps).checkApplicantAccount()).resolves.toBe("signed-out");
  });
});

describe("requireApplicant", () => {
  const applicantUser: DirectoryUser = { id: "u-2", displayName: "Elmer", status: "active", roles: [] };

  it("returns the applicant with the application's status", async () => {
    const deps = fakeDeps({ user: applicantUser, readOwnApplication: async () => ({ status: "awaiting_check" }) });
    await expect(createAuth(deps).requireApplicant()).resolves.toEqual({ id: "u-2", displayName: "Elmer", roles: [], applicationStatus: "awaiting_check" });
  });

  it("sends a signed-out visitor, or one without a second factor, to the sign-in page", async () => {
    await expect(createAuth(fakeDeps({ readSession: async () => null })).requireApplicant()).rejects.toThrow("applicant:signed-out");
    const unverified = fakeDeps({ readSession: async () => ({ ...session, secondFactorAgeMinutes: null }) });
    await expect(createAuth(unverified).requireApplicant()).rejects.toThrow("applicant:signed-out");
    expect(unverified.endSession).not.toHaveBeenCalled();
  });

  it("signs out anyone else (an admin) with 'not allowed'", async () => {
    const deps = fakeDeps();
    await expect(createAuth(deps).requireApplicant()).rejects.toThrow("applicant:not-allowed");
    expect(deps.endSession).toHaveBeenCalledWith("sess_1");
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: "u-1", role: "applicant", reason: "not-an-applicant" });
  });

  it("still sends anyone else away when Clerk can't end the session", async () => {
    const deps = fakeDeps({ endSession: vi.fn(async () => Promise.reject(new Error("clerk down"))) });
    await expect(createAuth(deps).requireApplicant()).rejects.toThrow("applicant:not-allowed");
    expect(deps.logDenied).toHaveBeenCalledWith({ userId: "u-1", role: "applicant", reason: "end-session-failed" });
  });
});

describe("captains (slice 2.3.2)", () => {
  const captainUser: DirectoryUser = { id: "u-9", displayName: "Kap. Juana", status: "active", roles: ["captain"] };

  it("requireRole: a captain signs in with an authenticator only, like an admin", async () => {
    await expect(createAuth(fakeDeps({ user: captainUser })).requireRole("captain")).resolves.toEqual({ id: "u-9", displayName: "Kap. Juana", roles: ["captain"] });
    const phone = fakeDeps({ user: captainUser, readAccount: async () => ({ authenticatorOn: true, hasPhoneNumber: true }) });
    await expect(createAuth(phone).requireRole("captain")).rejects.toThrow("captain:not-allowed");
    expect(phone.logDenied).toHaveBeenCalledWith({ userId: "u-9", role: "captain", reason: "sms-not-allowed" });
    const noApp = fakeDeps({ user: captainUser, readAccount: async () => ({ authenticatorOn: false, hasPhoneNumber: false }) });
    await expect(createAuth(noApp).requireRole("captain")).rejects.toThrow("captain:not-allowed");
  });

  it("getCaptain: the captain, or null (never signs out)", async () => {
    await expect(createAuth(fakeDeps({ user: captainUser })).getCaptain()).resolves.toEqual({ id: "u-9", displayName: "Kap. Juana", roles: ["captain"] });
    for (const deps of [
      fakeDeps({ user: adminUser }),
      fakeDeps({ user: { ...captainUser, status: "disabled" } }),
      fakeDeps({ user: captainUser, readSession: async () => null }),
      fakeDeps({ user: captainUser, readSession: async () => ({ ...session, secondFactorAgeMinutes: null }) }),
      fakeDeps({ user: captainUser, readAccount: async () => ({ authenticatorOn: true, hasPhoneNumber: true }) }),
    ]) {
      await expect(createAuth(deps).getCaptain()).resolves.toBeNull();
      expect(deps.endSession).not.toHaveBeenCalled();
    }
  });

  it("getCaptain asks the sign-in provider only about a captain with 2-step", async () => {
    const readAccount = vi.fn(async () => ({ authenticatorOn: true, hasPhoneNumber: false }));
    await createAuth(fakeDeps({ user: adminUser, readAccount })).getCaptain();
    expect(readAccount).not.toHaveBeenCalled();
  });

  it("requireApplicantOrCaptain: an applicant, or an activated captain", async () => {
    const applicant = fakeDeps({ user: { ...captainUser, roles: [] }, readOwnApplication: async () => ({ status: "awaiting_check" }) });
    await expect(createAuth(applicant).requireApplicantOrCaptain()).resolves.toMatchObject({ kind: "applicant", applicant: { id: "u-9", applicationStatus: "awaiting_check" } });
    await expect(createAuth(fakeDeps({ user: captainUser })).requireApplicantOrCaptain()).resolves.toEqual({
      kind: "captain",
      captain: { id: "u-9", displayName: "Kap. Juana", roles: ["captain"] },
    });
  });

  it("requireApplicantOrCaptain: a captain with a phone number is signed out with an explanation", async () => {
    const deps = fakeDeps({ user: captainUser, readAccount: async () => ({ authenticatorOn: true, hasPhoneNumber: true }) });
    await expect(createAuth(deps).requireApplicantOrCaptain()).rejects.toThrow("captain:not-allowed");
    expect(deps.endSession).toHaveBeenCalledWith("sess_1");
  });

  it("requireApplicantOrCaptain: a captain without 2-step in this session goes back to the sign-in, not signed out", async () => {
    const deps = fakeDeps({ user: captainUser, readSession: async () => ({ ...session, secondFactorAgeMinutes: null }) });
    await expect(createAuth(deps).requireApplicantOrCaptain()).rejects.toThrow(/^captain:signed-out$/);
    expect(deps.endSession).not.toHaveBeenCalled();
  });

  it("requireApplicantOrCaptain: anyone else is signed out, as on the applicant's pages", async () => {
    const admin = fakeDeps({ user: adminUser });
    await expect(createAuth(admin).requireApplicantOrCaptain()).rejects.toThrow("applicant:not-allowed");
    const visitor = fakeDeps({ readSession: async () => null });
    await expect(createAuth(visitor).requireApplicantOrCaptain()).rejects.toThrow("applicant:signed-out");
  });

  it("checkApplicantAccount: lets a captain on to the general sign-in, still refuses an admin", async () => {
    await expect(createAuth(fakeDeps({ user: captainUser })).checkApplicantAccount()).resolves.toBe("allowed");
    await expect(createAuth(fakeDeps({ user: { ...captainUser, roles: ["captain", "admin"] } })).checkApplicantAccount()).resolves.toBe("refused");
    await expect(createAuth(fakeDeps({ user: adminUser })).checkApplicantAccount()).resolves.toBe("refused");
  });
});
