import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "./database.types";

export type Db = SupabaseClient<Database>;

// Both values are public by design (row-level security protects the data); they
// are checked here so a missing setting fails with a clear message, not a 404.
const publicEnv = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
});

/**
 * A Supabase client that acts as the signed-in person: every query carries their
 * session token, so RLS decides what they see. The app never uses the secret key.
 */
export function createUserDb(getToken: () => Promise<string | null>): Db {
  const env = readPublicEnv();
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    accessToken: getToken,
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * A Supabase client for someone not signed in (the database's `anon` role): only
 * functions granted to anon answer, e.g. the join page's code check.
 */
export function createAnonDb(): Db {
  const env = readPublicEnv();
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function readPublicEnv() {
  return publicEnv.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}
