import { describe, expect, it, vi } from "vitest";
import {
  BootstrapError,
  checkClerkInstance,
  clerkErrorCodes,
  createAdmin,
  type ClerkAdminPort,
  type DbAdminPort,
} from "./admin-bootstrap";

function fakes(options: { existing?: boolean; dbFails?: boolean } = {}) {
  const clerk: ClerkAdminPort = {
    findUserIdByEmail: vi.fn(async () => (options.existing ? "user_old" : null)),
    createUser: vi.fn(async () => "user_new"),
    deleteUser: vi.fn(async () => {}),
  };
  const db: DbAdminPort = {
    insertAdmin: vi.fn(async () => {
      if (options.dbFails) throw new Error("db down");
      return "u-new";
    }),
    deleteUser: vi.fn(async () => {}),
  };
  return { clerk, db };
}

const input = { email: " Ana@Example.ph ", name: " Ana Admin ", password: "correct horse battery" };

describe("createAdmin", () => {
  it("creates the Clerk user with email only (no phone) and the database rows", async () => {
    const ports = fakes();
    await expect(createAdmin(input, ports)).resolves.toEqual({ userId: "u-new", externalId: "user_new" });
    expect(ports.clerk.createUser).toHaveBeenCalledWith({ email: "ana@example.ph", name: "Ana Admin", password: "correct horse battery" });
    expect(ports.db.insertAdmin).toHaveBeenCalledWith({ name: "Ana Admin", externalId: "user_new", role: "admin" });
  });

  it("creates a helpdesk member when asked (slice P.2.0), and no other role", async () => {
    const ports = fakes();
    await createAdmin({ ...input, role: "helpdesk" }, ports);
    expect(ports.db.insertAdmin).toHaveBeenCalledWith({ name: "Ana Admin", externalId: "user_new", role: "helpdesk" });
    // @ts-expect-error: only staff roles are accepted
    await expect(createAdmin({ ...input, role: "worker" }, fakes())).rejects.toBeInstanceOf(BootstrapError);
  });

  it("refuses an email that already has a Clerk user and changes nothing", async () => {
    const ports = fakes({ existing: true });
    await expect(createAdmin(input, ports)).rejects.toThrow(/already exists/);
    expect(ports.clerk.createUser).not.toHaveBeenCalled();
  });

  it("removes the Clerk user again when the database write fails", async () => {
    const ports = fakes({ dbFails: true });
    await expect(createAdmin(input, ports)).rejects.toBeInstanceOf(BootstrapError);
    expect(ports.clerk.deleteUser).toHaveBeenCalledWith("user_new");
  });

  it("asks for at least 15 characters (Clerk's setting), and never echoes the password", async () => {
    const error = await createAdmin({ ...input, password: "fourteen-chars" }, fakes()).catch((e: Error) => e);
    expect(error).toBeInstanceOf(BootstrapError);
    expect((error as Error).message).toMatch(/15 characters/);
    expect((error as Error).message).not.toContain("fourteen-chars");
  });

  it("accepts exactly 15 characters, refuses more than 72", async () => {
    await expect(createAdmin({ ...input, password: "a".repeat(15) }, fakes())).resolves.toBeTruthy();
    await expect(createAdmin({ ...input, password: "a".repeat(73) }, fakes())).rejects.toBeInstanceOf(BootstrapError);
  });

  it.each([{ email: "not-an-email" }, { name: "  " }])("validates the input %j", async (bad) => {
    await expect(createAdmin({ ...input, ...bad }, fakes())).rejects.toBeInstanceOf(BootstrapError);
  });
});

describe("checkClerkInstance", () => {
  it("accepts a development key", () => {
    expect(checkClerkInstance("sk_test_abc", false)).toBe("development");
  });

  it("refuses a production key unless --production is given", () => {
    expect(() => checkClerkInstance("sk_live_abc", false)).toThrow(/--production/);
    expect(checkClerkInstance("sk_live_abc", true)).toBe("production");
  });

  it.each([undefined, "", "pk_test_abc"])("refuses %j", (key) => {
    expect(() => checkClerkInstance(key, true)).toThrow(BootstrapError);
  });
});

describe("clerkErrorCodes", () => {
  it("lists Clerk's codes only", () => {
    expect(clerkErrorCodes({ errors: [{ code: "form_password_pwned", message: "secret detail" }] })).toBe("form_password_pwned");
  });

  it("doesn't pass through anything that isn't a plain code", () => {
    expect(clerkErrorCodes({ errors: [{ code: "<b>x</b>" }] })).toBe("unknown error");
    expect(clerkErrorCodes(new Error("boom"))).toBe("unknown error");
  });
});
