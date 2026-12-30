import { unstable_rethrow } from "next/navigation";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { getPathname, redirect } from "@/i18n/navigation";
import { JoinCaptain } from "@/components/auth/JoinCaptain";
import { SkyShell } from "@/components/SkyShell";
import { currentUserDb, getApplicant, getCaptain, sessionState } from "@/server/auth";
import { readOwnApplication } from "@/server/join/application";
import { joinStart, type JoinStart } from "@/server/join/join-start";
import { applicantReady, beginJoin, checkJoinCode, claimJoin, finishDocumentUpload, sendApplication, startDocumentUpload } from "./actions";
import { SignInLogo } from "@/components/auth/SignInLogo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("JoinCaptain");
  // Reached from an invite email only: nothing here for search engines.
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function JoinPage() {
  const locale = await getLocale();
  const start = await whereToStart();
  // An activated captain has nothing left to join (slice 2.3.2); a returned applicant
  // sends the named documents again on My application (slice 2.3.3).
  if (start.kind === "captain" || start.kind === "returned") return redirect({ href: "/captain/application", locale });
  return (
    <SkyShell languageHref="/join">
      <JoinCaptain
        logo={<SignInLogo />}
        start={start}
        checkCode={checkJoinCode}
        beginJoin={beginJoin}
        claimJoin={claimJoin}
        applicantReady={applicantReady}
        startDocumentUpload={startDocumentUpload}
        finishDocumentUpload={finishDocumentUpload}
        sendApplication={sendApplication}
        homeHref={getPathname({ href: "/", locale })}
        signInHref={getPathname({ href: "/sign-in", locale })}
        applicationHref={getPathname({ href: "/captain/application", locale })}
      />
    </SkyShell>
  );
}

/** Who is here (story 2.2, slice 2.2.3): a visitor, or a captain coming back later. */
async function whereToStart(): Promise<JoinStart> {
  try {
    return await joinStart({
      sessionState,
      applicant: getApplicant,
      isCaptain: async () => (await getCaptain()) !== null,
      async readApplication(userId) {
        const db = await currentUserDb();
        return db ? readOwnApplication(db, userId) : null;
      },
    });
  } catch (err) {
    // Next's own signals (a request-time API during the build's prerender, redirects)
    // go back to Next: caught, the build logged a false failure (2.2.3 review).
    unstable_rethrow(err)
    // A prefetch's prerender ends while our fetch is still running: Next rejects that
    // fetch on purpose and React handles it (seen in 2.2.3's e2e). Not a failure.
    if (isPrerenderAbort(err)) throw err;
    // The code step still works; a signed-in captain then gets the join's own messages.
    // The name and the database's error code only (no ids, names or emails).
    const code = err instanceof Error ? (err.cause as { code?: unknown } | undefined)?.code : undefined;
    console.error("join: start state failed", { error: err instanceof Error ? err.name : "unknown", code: typeof code === "string" && code ? code : "none" });
    return { kind: "visitor" };
  }
}

/** Next's "fetch() rejects when the prerender is complete", also when wrapped (supabase-js keeps it as the cause). */
function isPrerenderAbort(err: unknown): boolean {
  let e: unknown = err;
  for (let depth = 0; depth < 3 && typeof e === "object" && e !== null; depth++) {
    const { message, cause } = e as { message?: unknown; cause?: unknown };
    if (typeof message === "string" && message.includes("During prerendering, fetch() rejects")) return true;
    e = cause;
  }
  return false;
}
