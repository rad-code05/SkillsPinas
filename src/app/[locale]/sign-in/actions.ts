"use server";

import { hasLocale } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { checkApplicantAccount, getApplicant, getCaptain, sessionState, type ApplicantAccountCheck } from "@/server/auth";
import { applicantDestination } from "@/server/join/join-start";
import type { SignInDestination } from "@/components/auth/SignInFlow";

// The general sign-in's server actions: thin wrappers, the rules live in
// src/server/auth and src/server/join/join-start.ts. The invite step reuses the
// join's own code check and claim (../join/actions.ts).

/** Before 2-step setup: may this (pending) account go on, or must it claim its invite first? */
export async function checkSignInAccount(): Promise<ApplicantAccountCheck> {
  try {
    return await checkApplicantAccount();
  } catch (err) {
    console.error("sign-in: account check failed", { error: err instanceof Error ? err.name : "unknown" });
    throw err;
  }
}

/**
 * Once signed in: the captain's join (unfinished) or My application, in this
 * language. The page binds its locale (Next's root params can't be read inside a
 * Server Action); checked here, it only picks the language of the path.
 */
export async function signInDestination(locale: unknown): Promise<SignInDestination> {
  try {
    const where = await applicantDestination({ sessionState, applicant: getApplicant, isCaptain: async () => (await getCaptain()) !== null });
    if (where.kind === "go") return { kind: "go", href: getPathname({ href: where.path, locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale }) };
    if (where.kind === "signed-out") return { kind: "failed" };
    return where;
  } catch (err) {
    console.error("sign-in: destination failed", { error: err instanceof Error ? err.name : "unknown" });
    return { kind: "failed" };
  }
}
