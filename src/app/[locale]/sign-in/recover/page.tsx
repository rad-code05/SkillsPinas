import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { LostAuthenticator } from "@/components/auth/LostAuthenticator";
import { RecoverFlow } from "@/components/auth/RecoverFlow";
import { RECOVER_TAB_PARAM, recoverTabFrom } from "@/components/auth/recover-tab";
import { RecoverTabs } from "@/components/auth/RecoverTabs";
import { SignInLogo } from "@/components/auth/SignInLogo";
import { SkyShell } from "@/components/SkyShell";
import { getPathname } from "@/i18n/navigation";

export async function generateMetadata({ searchParams }: PageProps<"/[locale]/sign-in/recover">): Promise<Metadata> {
  const t = await getTranslations("SignInRecover");
  const tab = recoverTabFrom((await searchParams)[RECOVER_TAB_PARAM]);
  return { title: tab === "authenticator" ? t("lost.metaTitle") : t("metaTitle") };
}

// The general sign-in's recovery (slice 2.2.6; captains so far): "Forgot password"
// (the reset, from "Forgot?" on /sign-in) and "Lost my authenticator" (guidance,
// `?tab=authenticator`, from the sign-in's 2-step step). The same flow as the
// admin's recovery page. Finishing the reset signs the captain in; "Continue" then
// goes through /sign-in, which knows where a signed-in account goes (the join, My
// application, or a refusal).
export default async function SignInRecoverPage({ searchParams }: PageProps<"/[locale]/sign-in/recover">) {
  const { [RECOVER_TAB_PARAM]: tabParam } = await searchParams;
  const locale = await getLocale();
  const tab = recoverTabFrom(tabParam);
  const tabs = <RecoverTabs current={tab} query={{}} pathname="/sign-in/recover" texts="SignInRecover" />;
  const loginHref = { pathname: "/sign-in" as const, query: {} };
  return (
    <SkyShell languageHref={{ pathname: "/sign-in/recover", query: tab === "authenticator" ? { [RECOVER_TAB_PARAM]: tab } : {} }}>
      {tab === "authenticator" ? (
        <LostAuthenticator logo={<SignInLogo />} tabs={tabs} texts="SignInRecover" loginHref={loginHref} />
      ) : (
        <RecoverFlow
          logo={<SignInLogo />}
          texts="SignInRecover"
          loginHref={loginHref}
          doneHref={getPathname({ href: "/sign-in", locale })}
          tabs={tabs}
        />
      )}
    </SkyShell>
  );
}
