import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { AdminSignIn } from "@/components/auth/AdminSignIn";
import { SkyShell } from "@/components/SkyShell";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { RETURN_PARAM, safeReturnPath } from "@/server/auth/return-path";
import { afterAdminSignIn, checkAdminAccount } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminLogin");
  return { title: t("metaTitle") };
}

export default async function AdminLoginPage({ searchParams }: PageProps<"/[locale]/admin/login">) {
  const { reason, [RETURN_PARAM]: next } = await searchParams;
  const locale = (await getLocale()) as Locale;
  // The page the admin asked for, checked here (no open redirect); else the console.
  const back = safeReturnPath(next, locale);
  const returnPath = back ?? getPathname({ href: "/admin", locale });
  return (
    // Switching language keeps the page to return to.
    <SkyShell languageHref={back ? { pathname: "/admin/login", query: { [RETURN_PARAM]: back } } : "/admin/login"}>
      <AdminSignIn
        notAllowed={reason === "not-allowed"}
        expired={reason === "expired"}
        returnPath={returnPath}
        checkAdminAccount={checkAdminAccount}
        afterSignIn={afterAdminSignIn}
      />
    </SkyShell>
  );
}
