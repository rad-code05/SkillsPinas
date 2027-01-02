// Creates a staff account (admin, or helpdesk since slice P.2.0): a Clerk user (email + password, no phone number, so
// SMS 2-step can never be added) plus our users, user_identities and user_roles
// rows. Used by `npm run admin:create` (by hand, story 1.3) and the e2e tests.
// Runs outside Next (plain Node with type stripping): relative imports only,
// `import type` for anything from the app, and no secrets in any message.

import { createClerkClient } from "@clerk/backend";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "../db/database.types";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH, passwordTooLong } from "../../lib/password-policy.ts";

/** Staff roles this script may create: both sign in with an authenticator app only. */
export const STAFF_ROLES = ["admin", "helpdesk"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const adminInput = z.object({
  role: z.enum(STAFF_ROLES).default("admin"),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  name: z.string().trim().min(1).max(80),
  // Same rule as Clerk's dashboard setting (password-policy.ts): checked here first
  // so the script explains it instead of failing at Clerk.
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters for an admin password.`)
    .refine((p) => !passwordTooLong(p), `Use at most ${PASSWORD_MAX_BYTES} bytes (plain letters and digits: ${PASSWORD_MAX_BYTES} characters) for an admin password.`),
});
export type AdminInput = z.input<typeof adminInput>;

export interface ClerkAdminPort {
  findUserIdByEmail(email: string): Promise<string | null>;
  createUser(user: { email: string; name: string; password: string }): Promise<string>;
  deleteUser(externalId: string): Promise<void>;
}

export interface DbAdminPort {
  /** Inserts users + user_identities + user_roles(role); returns our user id. */
  insertAdmin(admin: { name: string; externalId: string; role: StaffRole }): Promise<string>;
  deleteUser(userId: string): Promise<void>;
}

export class BootstrapError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "BootstrapError";
  }
}

/**
 * Only a development Clerk instance unless `production` is set on purpose, so a
 * mistyped key can't create a real admin by accident.
 */
export function checkClerkInstance(secretKey: string | undefined, production: boolean): "development" | "production" {
  if (secretKey?.startsWith("sk_test_")) return "development";
  if (secretKey?.startsWith("sk_live_")) {
    if (!production) throw new BootstrapError("This is a production Clerk key. Add --production if that is really what you want.");
    return "production";
  }
  throw new BootstrapError("CLERK_SECRET_KEY is missing or not a Clerk secret key.");
}

export async function createAdmin(
  input: AdminInput,
  ports: { clerk: ClerkAdminPort; db: DbAdminPort },
): Promise<{ userId: string; externalId: string }> {
  const parsed = adminInput.safeParse(input);
  if (!parsed.success) throw new BootstrapError(parsed.error.issues.map((i) => i.message).join(" "));
  const admin = parsed.data;

  if (await ports.clerk.findUserIdByEmail(admin.email)) {
    throw new BootstrapError("A Clerk user with this email already exists. Nothing was changed.");
  }
  const externalId = await ports.clerk.createUser({ email: admin.email, name: admin.name, password: admin.password });
  try {
    const userId = await ports.db.insertAdmin({ name: admin.name, externalId, role: admin.role });
    return { userId, externalId };
  } catch (error) {
    // Don't leave a Clerk account that has no role behind.
    await ports.clerk.deleteUser(externalId);
    throw new BootstrapError("Saving the admin in the database failed; the Clerk user was removed again.", { cause: error });
  }
}

/** Removes an admin made by createAdmin (e2e clean-up). */
export async function deleteAdmin(
  ids: { userId: string; externalId: string },
  ports: { clerk: ClerkAdminPort; db: DbAdminPort },
): Promise<void> {
  await ports.db.deleteUser(ids.userId);
  await ports.clerk.deleteUser(ids.externalId);
}

export function clerkAdminPort(secretKey: string): ClerkAdminPort {
  const clerk = createClerkClient({ secretKey });
  return {
    async findUserIdByEmail(email) {
      const list = await clerk.users.getUserList({ emailAddress: [email], limit: 1 });
      return list.data[0]?.id ?? null;
    },
    async createUser({ email, name, password }) {
      try {
        const user = await clerk.users.createUser({ emailAddress: [email], firstName: name, password });
        return user.id;
      } catch (error) {
        // Clerk's error codes are safe to show (e.g. form_password_pwned); the rest isn't.
        throw new BootstrapError(`Clerk refused the new user (${clerkErrorCodes(error)}). Nothing was changed.`, { cause: error });
      }
    },
    async deleteUser(externalId) {
      await clerk.users.deleteUser(externalId);
    },
  };
}

export function clerkErrorCodes(error: unknown): string {
  const errors = (error as { errors?: unknown })?.errors;
  const codes = Array.isArray(errors)
    ? errors.map((e) => (e as { code?: unknown })?.code).filter((c): c is string => typeof c === "string" && /^[a-z0-9_]+$/.test(c))
    : [];
  return codes.length ? codes.join(", ") : "unknown error";
}

/** Uses the Supabase secret key: the bootstrap script and tests only, never the app. */
export function dbAdminPort(url: string, secretKey: string): DbAdminPort {
  const db = createClient<Database>(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    async insertAdmin({ name, externalId, role }) {
      const user = await db.from("users").insert({ display_name: name }).select("id").single();
      if (user.error) throw new BootstrapError("Could not add the user row.", { cause: user.error });
      const userId = user.data.id;
      const rest = await Promise.all([
        db.from("user_identities").insert({ provider: "clerk", external_id: externalId, user_id: userId }),
        db.from("user_roles").insert({ user_id: userId, role }),
      ]);
      const failed = rest.find((r) => r.error);
      if (failed) {
        await db.from("users").delete().eq("id", userId); // cascades to the other two
        throw new BootstrapError("Could not add the identity or role row.", { cause: failed.error });
      }
      return userId;
    },
    async deleteUser(userId) {
      const result = await db.from("users").delete().eq("id", userId);
      if (result.error) throw new BootstrapError("Could not remove the user row.", { cause: result.error });
    },
  };
}
