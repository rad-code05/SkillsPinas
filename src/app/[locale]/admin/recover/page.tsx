import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { LostAuthenticator } from "@/components/auth/LostAuthenticator";
import { RecoverFlow } from "@/components/auth/RecoverFlow";
import { RECOVER_TAB_PARAM, recoverTabFrom } from "@/components/auth/recover-tab";
import { RecoverTabs } from "@/components/auth/RecoverTabs";
import { SkyShell } from "@/components/SkyShell";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { RETURN_PARAM, safeReturnPath } from "@/server/auth/return-path";
import { afterAdminSignIn } from "../login/actions";
import { SignInLogo } from "@/components/auth/SignInLogo";

export async function generateMetadata({ searchParams }: PageProps<"/[locale]/admin/recover">): Promise<Metadata> {
  const t = await getTranslations("AdminRecover");
  const tab = recoverTabFrom((await searchParams)[RECOVER_TAB_PARAM]);
  return { title: tab === "authenticator" ? t("lost.metaTitle") : t("metaTitle") };
}

// Admin recovery: "Forgot password" (the reset, from "Forgot?" on the admin login)
// and "Lost my authenticator" (guidance, `?tab=authenticator`, from the login's
// 2-step step). Open to signed-out visitors (the proxy lets it through); finishing
// the reset signs the admin in.
export default async function AdminRecoverPage({ searchParams }: PageProps<"/[locale]/admin/recover">) {
  const { [RETURN_PARAM]: next, [RECOVER_TAB_PARAM]: tabParam } = await searchParams;
  const locale = (await getLocale()) as Locale;
  const tab = recoverTabFrom(tabParam);
  // The page the admin first asked for, checked here (no open redirect); else the console.
  const back = safeReturnPath(next, locale);
  const returnPath = back ?? getPathname({ href: "/admin", locale });
  const backQuery: Record<string, string> = back ? { [RETURN_PARAM]: back } : {};
  const tabs = <RecoverTabs current={tab} query={backQuery} pathname="/admin/recover" texts="AdminRecover" />;
  const loginHref = { pathname: "/admin/login" as const, query: backQuery };
  return (
    <SkyShell
      languageHref={{ pathname: "/admin/recover", query: tab === "authenticator" ? { ...backQuery, [RECOVER_TAB_PARAM]: tab } : backQuery }}
    >
      {tab === "authenticator" ? (
        <LostAuthenticator logo={<SignInLogo />} tabs={tabs} texts="AdminRecover" loginHref={loginHref} />
      ) : (
        <RecoverFlow
          logo={<SignInLogo />}
          texts="AdminRecover"
          loginHref={loginHref}
          doneHref={returnPath}
          afterSignIn={afterAdminSignIn.bind(null, locale, back)}
          tabs={tabs}
        />
      )}
    </SkyShell>
  );
}
