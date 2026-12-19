"use server";

import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { createAnonDb } from "@/server/db/supabase";
import { currentUserDb, getApplicant, issueSignUpTicket, newAccountSession } from "@/server/auth";
import { checkInviteCode, supabaseInviteCodeStore, type CodeCheckResult } from "@/server/join/invite-code";
import {
  beginCaptainJoin,
  claimCaptainInvite,
  supabaseCaptainJoinStore,
  supabaseClaimStore,
  type BeginResult,
  type ClaimResult,
} from "@/server/join/captain-join";
import {
  finishProofUpload,
  startProofUpload,
  supabaseProofStorage,
  supabaseProofStore,
  type FinishResult,
  type ProofDeps,
  type StartResult,
} from "@/server/join/documents";

/**
 * The join page's code check. A thin wrapper: the rules live in src/server/join and
 * the database. The visitor isn't signed in yet, so it asks as `anon`.
 * x-real-ip is set by Vercel's proxy (a visitor can't choose it there); local runs
 * have none unless a test sends one.
 */
export async function checkJoinCode(code: unknown): Promise<CodeCheckResult> {
  const ip = (await headers()).get("x-real-ip");
  return checkInviteCode(code, ip, {
    store: supabaseInviteCodeStore(createAnonDb()),
    key: process.env.IP_HASH_KEY,
    log: (message, detail) => console.error(message, detail),
  });
}

/**
 * "Continue" after a valid code: the code again (same tries) and a sign-up ticket
 * for the invite's email. Only the ticket and the email go back to the browser.
 */
export async function beginJoin(code: unknown): Promise<BeginResult> {
  const ip = (await headers()).get("x-real-ip");
  return beginCaptainJoin(code, ip, {
    store: supabaseCaptainJoinStore(createAnonDb()),
    key: process.env.IP_HASH_KEY,
    issueTicket: issueSignUpTicket,
    log: (message, detail) => console.error(message, detail),
  });
}

/** Right after the sign-up: the new account claims the invite (or is deleted again). */
export async function claimJoin(code: unknown): Promise<ClaimResult> {
  return claimCaptainInvite(code, {
    account: async () => {
      const account = await newAccountSession();
      return account && { email: account.email, claims: supabaseClaimStore(account.db), deleteAccount: account.deleteAccount };
    },
    log: (message, detail) => console.error(message, detail),
  });
}

/** After 2-step is set up: is this session a captain applicant (2-step, open application)? */
export async function applicantReady(): Promise<boolean> {
  try {
    return (await getApplicant()) !== null;
  } catch (err) {
    console.error("join: applicant check failed", { error: err instanceof Error ? err.name : "unknown" });
    return false;
  }
}

/** Documents step: a signed upload for one file (its kind, type and size). */
export async function startDocumentUpload(input: unknown): Promise<StartResult> {
  const deps = await proofDeps();
  return typeof deps === "string" ? { kind: deps } : startProofUpload(input, deps);
}

/** Documents step: after the upload, the byte check and the record. */
export async function finishDocumentUpload(input: unknown): Promise<FinishResult> {
  const deps = await proofDeps();
  return typeof deps === "string" ? { kind: deps } : finishProofUpload(input, deps);
}

/** The applicant's own session (2-step, unfinished application): never the secret key. */
async function proofDeps(): Promise<ProofDeps | "not-open" | "failed"> {
  const log = (message: string, detail: Record<string, string>) => console.error(message, detail);
  try {
    const applicant = await getApplicant();
    const db = applicant?.applicationStatus === "unfinished" ? await currentUserDb() : null;
    if (!applicant || !db) return "not-open";
    return {
      async applicationId() {
        const { data, error } = await db
          .from("captain_applications")
          .select("id")
          .eq("user_id", applicant.id)
          .eq("status", "unfinished")
          .maybeSingle();
        if (error) throw new Error(`application read failed (${error.code})`);
        return data?.id ?? null;
      },
      newId: randomUUID,
      storage: supabaseProofStorage(db),
      store: supabaseProofStore(db),
      log,
    };
  } catch (err) {
    log("join: applicant check failed", { error: err instanceof Error ? err.name : "unknown" });
    return "failed";
  }
}
