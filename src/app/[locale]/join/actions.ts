"use server";

import { headers } from "next/headers";
import { createAnonDb } from "@/server/db/supabase";
import { checkInviteCode, supabaseInviteCodeStore, type CodeCheckResult } from "@/server/join/invite-code";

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
