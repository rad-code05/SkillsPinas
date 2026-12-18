import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { JoinCaptain } from "@/components/join/JoinCaptain";
import { SkyShell } from "@/components/SkyShell";
import { applicantReady, beginJoin, checkJoinCode, claimJoin } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("JoinCaptain");
  // Reached from an invite email only: nothing here for search engines.
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default function JoinPage() {
  return (
    <SkyShell languageHref="/join">
      <JoinCaptain checkCode={checkJoinCode} beginJoin={beginJoin} claimJoin={claimJoin} applicantReady={applicantReady} />
    </SkyShell>
  );
}
