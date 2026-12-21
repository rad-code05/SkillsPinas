import { z } from "zod";
import type { Db } from "@/server/db/supabase";
import { ipHash, ipHashKey, normalizeInviteCode } from "./invite-code";

// The captain join after a valid code (story 2.2, slice 2.2.1):
// 1. begin: "Continue" checks the code again (same tries as the code check) and gets
//    a sign-up ticket for the invite's email; the browser signs up with it.
// 2. claim: the new account claims the invite (user, application, invite Used) in
//    one database transaction. Clerk and our database can't share a transaction, so
//    after a final refusal the brand-new sign-in account is deleted again; after a
//    database error it is kept (the claim may have been saved, and it's safe to retry).
// Logs carry outcomes and error codes only: never codes, emails, names or ids.

type DbError = { code?: string; hint?: string | null } | null;

export interface CaptainJoinStore {
  begin(code: string, ipHash: string): Promise<{ data: unknown; error: DbError }>;
}

export interface ClaimStore {
  claim(code: string): Promise<{ data: unknown; error: DbError }>;
}

export function supabaseCaptainJoinStore(db: Db): CaptainJoinStore {
  return { begin: async (code, hash) => db.rpc("begin_captain_join", { p_code: code, p_ip_hash: hash }) };
}

export function supabaseClaimStore(db: Db): ClaimStore {
  // The database compares the invite with the email claim of the session token.
  return { claim: async (code) => db.rpc("claim_captain_invite", { p_code: code }) };
}

/** What stops a join; the page has a message for each. */
export type JoinRefusal = "wrong" | "used" | "expired" | "revoked" | "rate-limited" | "failed";

export type BeginResult = { kind: "ready"; email: string; ticket: string } | { kind: JoinRefusal };

const beginRow = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("valid"), email: z.email() }),
  z.object({ outcome: z.enum(["wrong", "used", "expired", "revoked", "rate_limited", "busy"]) }),
]);

export type BeginDeps = {
  store: CaptainJoinStore;
  /** IP_HASH_KEY; missing means every begin fails (never an unkeyed hash). */
  key: string | undefined;
  /** A sign-up ticket for this email from the sign-in provider, or null. */
  issueTicket: (email: string) => Promise<string | null>;
  log: (message: string, detail: Record<string, string>) => void;
};

export async function beginCaptainJoin(input: unknown, ip: string | null, deps: BeginDeps): Promise<BeginResult> {
  const code = typeof input === "string" ? normalizeInviteCode(input) : null;
  if (!code) return { kind: "wrong" };
  if (!ipHashKey.safeParse(deps.key).success) {
    deps.log("join: IP_HASH_KEY is missing or too short", {});
    return { kind: "failed" };
  }

  const { data, error } = await deps.store.begin(code, ipHash(ip ?? "unknown", deps.key as string));
  if (error) {
    deps.log("join: begin failed", { code: error.code ?? "unknown" });
    return { kind: "failed" };
  }
  const parsed = z.array(beginRow).length(1).safeParse(data);
  if (!parsed.success) {
    deps.log("join: begin returned an unexpected shape", {});
    return { kind: "failed" };
  }
  const answer = parsed.data[0]!;
  if (answer.outcome === "rate_limited") return { kind: "rate-limited" };
  if (answer.outcome === "busy") {
    deps.log("join: global code-check cap reached", {});
    return { kind: "rate-limited" };
  }
  if (answer.outcome !== "valid") return { kind: answer.outcome };

  let ticket: string | null;
  try {
    ticket = await deps.issueTicket(answer.email);
  } catch (err) {
    deps.log("join: sign-up ticket failed", { error: err instanceof Error ? err.name : "unknown" });
    return { kind: "failed" };
  }
  if (!ticket) {
    deps.log("join: sign-up ticket missing from the invitation", {});
    return { kind: "failed" };
  }
  return { kind: "ready", email: answer.email, ticket };
}

/** The sign-in account of this request, right after its sign-up (2-step not set up yet). */
export type NewAccount = { claims: ClaimStore; deleteAccount: () => Promise<void> };

export type ClaimResult =
  | { kind: "claimed" }
  | { kind: JoinRefusal }
  | { kind: "application-open" }
  | { kind: "email-mismatch" }
  | { kind: "not-signed-in" }
  | { kind: "taken" };

const claimOutcome = z.enum([
  "claimed",
  "already_linked",
  "rate_limited",
  "wrong",
  "used",
  "expired",
  "revoked",
  "email_mismatch",
  "application_open",
]);

export type ClaimDeps = {
  account: () => Promise<NewAccount | null>;
  log: (message: string, detail: Record<string, string>) => void;
};

export async function claimCaptainInvite(input: unknown, deps: ClaimDeps): Promise<ClaimResult> {
  let account: NewAccount | null;
  try {
    account = await deps.account();
  } catch (err) {
    deps.log("join: reading the new account failed", { error: err instanceof Error ? err.name : "unknown" });
    return { kind: "failed" };
  }
  if (!account) return { kind: "not-signed-in" };

  // Always the database's answer, even for a broken code: it says
  // first whether this account already belongs to someone, and such an account is
  // never deleted (review of 2.2.1). The database tidies the code itself.
  const code = typeof input === "string" ? (normalizeInviteCode(input) ?? input.slice(0, 64)) : "";
  const { data, error } = await account.claims.claim(code);
  if (error) {
    // Maybe saved after all, or our setup is wrong (hint email_claim_missing: the
    // session token has no email): keep the account, the claim is safe to retry.
    // Only our own hint is logged: other hints are free text from Postgres or PostgREST.
    deps.log("join: claim failed", {
      code: error.code ?? "unknown",
      ...(error.hint === "email_claim_missing" ? { hint: error.hint } : {}),
    });
    return { kind: "failed" };
  }
  const parsed = claimOutcome.safeParse(data);
  if (!parsed.success) {
    deps.log("join: claim returned an unexpected shape", {});
    return { kind: "failed" };
  }
  const outcome = parsed.data;

  if (outcome === "claimed") return { kind: "claimed" };
  // An account that already belongs to someone is never deleted here.
  if (outcome === "already_linked") {
    deps.log("join: claim by an account that already has a user", {});
    return { kind: "taken" };
  }
  // Not final: the same account may try again after the hour.
  if (outcome === "rate_limited") return { kind: "rate-limited" };

  // A final refusal: the new account must not stay behind without a claim.
  deps.log("join: claim refused", { outcome });
  try {
    await account.deleteAccount();
  } catch (err) {
    deps.log("join: deleting the unclaimed account failed", { error: err instanceof Error ? err.name : "unknown" });
  }
  // Final too: the account is gone, so a retry could never succeed (2.2.3 review).
  if (outcome === "email_mismatch") return { kind: "email-mismatch" };
  if (outcome === "application_open") return { kind: "application-open" };
  return { kind: outcome };
}
