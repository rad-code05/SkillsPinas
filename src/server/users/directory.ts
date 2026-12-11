import type { Db } from "@/server/db/supabase";
import type { AppRole } from "@/server/auth/types";

export type DirectoryUser = {
  id: string;
  displayName: string;
  status: "active" | "disabled";
  roles: AppRole[];
};

/** Reads users through RLS, so a caller only ever sees what their token allows. */
export interface UserDirectory {
  /** Our user for a sign-in provider id, or null if there is none. */
  findByExternalId(provider: "clerk", externalId: string): Promise<DirectoryUser | null>;
}

export class DirectoryError extends Error {
  constructor(step: string, options?: { cause?: unknown }) {
    // The step only: never ids, names or emails in messages (Data Privacy Act).
    super(`User directory: ${step} failed`, options);
    this.name = "DirectoryError";
  }
}

export function supabaseDirectory(db: Db): UserDirectory {
  return {
    async findByExternalId(provider, externalId) {
      const identity = await db
        .from("user_identities")
        .select("user_id")
        .eq("provider", provider)
        .eq("external_id", externalId)
        .maybeSingle();
      if (identity.error) throw new DirectoryError("identity lookup", { cause: identity.error });
      if (!identity.data) return null;

      const user = await db
        .from("users")
        .select("id, display_name, status, user_roles!user_roles_user_id_fkey(role)")
        .eq("id", identity.data.user_id)
        .maybeSingle();
      if (user.error) throw new DirectoryError("user lookup", { cause: user.error });
      if (!user.data) return null;

      return {
        id: user.data.id,
        displayName: user.data.display_name,
        status: user.data.status,
        roles: user.data.user_roles.map((r) => r.role),
      };
    },
  };
}
