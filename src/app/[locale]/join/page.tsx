import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { getPathname } from "@/i18n/navigation";
import { JoinCaptain } from "@/components/auth/JoinCaptain";
import { SkyShell } from "@/components/SkyShell";
import { applicantReady, beginJoin, checkJoinCode, claimJoin, finishDocumentUpload, startDocumentUpload } from "./actions";
import { SignInLogo } from "@/components/auth/SignInLogo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("JoinCaptain");
  // Reached from an invite email only: nothing here for search engines.
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function JoinPage() {
  const locale = await getLocale();
  return (
    <SkyShell languageHref="/join">
      <JoinCaptain logo={<SignInLogo />} checkCode={checkJoinCode} beginJoin={beginJoin} claimJoin={claimJoin} applicantReady={applicantReady}
        startDocumentUpload={startDocumentUpload}
        finishDocumentUpload={finishDocumentUpload}
        homeHref={getPathname({ href: "/", locale })}
      />
    </SkyShell>
  );
}
