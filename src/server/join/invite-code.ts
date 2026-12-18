import { createHmac } from "node:crypto";
import { z } from "zod";
import type { Db } from "@/server/db/supabase";

// The captain join's first step (story 2.2, slice 2.2.0): is this invite code good?
// The database owns the rules (public.check_captain_invite_code): which outcomes a
// code gets, 10 tries per IP per hour and 1,000 in all. This service tidies the
// input, keys the visitor's IP into a hash (no IP address leaves this file) and
// turns every answer into a result the page can show.
// Logs carry outcomes and error codes only: never codes, IPs, names or hashes.

/** 10 characters from the alphabet without look-alikes (as made by the database). */
const CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/;

/** Spaces and hyphens dropped, upper case; null when it can't be a whole code. */
export function normalizeInviteCode(input: string): string | null {
  const clean = input.slice(0, 64).replace(/[\s-]/g, "").toUpperCase();
  return CODE.test(clean) ? clean : null;
}

/** At least 32 characters; made with `openssl rand -hex 32`. */
export const ipHashKey = z.string().min(32);

/** HMAC-SHA256 of the IP, hex: the same visitor always gets the same bucket, and
 * the stored value can't be turned back into an address without the key. */
export function ipHash(ip: string, key: string): string {
  return createHmac("sha256", ipHashKey.parse(key)).update(ip).digest("hex");
}

export type InviteCard = { fullName: string; barangay: string; city: string; expiresAt: string };

export type CodeCheckResult =
  | { kind: "valid"; invite: InviteCard }
  | { kind: "wrong" }
  | { kind: "used" }
  | { kind: "expired" }
  | { kind: "revoked" }
  /** 10 tries from this IP in this hour, or 1,000 in all. */
  | { kind: "rate-limited" }
  | { kind: "failed" };

type DbError = { code?: string } | null;

export interface InviteCodeStore {
  check(code: string, ipHash: string): Promise<{ data: unknown; error: DbError }>;
}

export function supabaseInviteCodeStore(db: Db): InviteCodeStore {
  return {
    check: async (code, hash) => db.rpc("check_captain_invite_code", { p_code: code, p_ip_hash: hash }),
  };
}

const row = z.discriminatedUnion("outcome", [
  z.object({
    outcome: z.literal("valid"),
    full_name: z.string().min(1),
    barangay_name: z.string().min(1),
    city_name: z.string().min(1),
    expires_at: z.string().min(1),
  }),
  z.object({ outcome: z.enum(["wrong", "used", "expired", "revoked", "rate_limited", "busy"]) }),
]);

export type CheckDeps = {
  store: InviteCodeStore;
  /** IP_HASH_KEY; missing means every check fails (never an unkeyed hash). */
  key: string | undefined;
  log: (message: string, detail: Record<string, string>) => void;
};

/**
 * Checks one try. `ip` is the visitor's address as the host reports it, or null
 * when there is none (local runs): those share one bucket.
 */
export async function checkInviteCode(input: unknown, ip: string | null, deps: CheckDeps): Promise<CodeCheckResult> {
  // Not a whole code: the same answer as a wrong one, without spending a try.
  const code = typeof input === "string" ? normalizeInviteCode(input) : null;
  if (!code) return { kind: "wrong" };

  if (!ipHashKey.safeParse(deps.key).success) {
    deps.log("join: IP_HASH_KEY is missing or too short", {});
    return { kind: "failed" };
  }
  const { data, error } = await deps.store.check(code, ipHash(ip ?? "unknown", deps.key as string));
  if (error) {
    deps.log("join: code check failed", { code: error.code ?? "unknown" });
    return { kind: "failed" };
  }
  const parsed = z.array(row).length(1).safeParse(data);
  if (!parsed.success) {
    deps.log("join: code check returned an unexpected shape", {});
    return { kind: "failed" };
  }
  const answer = parsed.data[0]!;
  switch (answer.outcome) {
    case "valid":
      return {
        kind: "valid",
        invite: { fullName: answer.full_name, barangay: answer.barangay_name, city: answer.city_name, expiresAt: answer.expires_at },
      };
    case "rate_limited":
      return { kind: "rate-limited" };
    case "busy":
      // Everyone is blocked until the hour ends: worth a line in the logs.
      deps.log("join: global code-check cap reached", {});
      return { kind: "rate-limited" };
    default:
      return { kind: answer.outcome };
  }
}
