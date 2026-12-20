import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { getPathname } from "@/i18n/navigation";
import { JoinCaptain } from "@/components/auth/JoinCaptain";
import { SkyShell } from "@/components/SkyShell";
import { currentUserDb, getApplicant, sessionState } from "@/server/auth";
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
        joinHref={getPathname({ href: "/join", locale })}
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
      async readApplication(userId) {
        const db = await currentUserDb();
        return db ? readOwnApplication(db, userId) : null;
      },
    });
  } catch (err) {
    // The code step still works; a signed-in captain then gets the join's own messages.
    console.error("join: start state failed", { error: err instanceof Error ? err.name : "unknown" });
    return { kind: "visitor" };
  }
}
