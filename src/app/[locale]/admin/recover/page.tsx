import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { AdminRecover } from "@/components/auth/AdminRecover";
import { SkyShell } from "@/components/SkyShell";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { RETURN_PARAM, safeReturnPath } from "@/server/auth/return-path";
import { afterAdminSignIn } from "../login/actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminRecover");
  return { title: t("metaTitle") };
}

// Admin password reset ("Forgot?" on the admin login). Open to signed-out visitors
// (the proxy lets it through); finishing it signs the admin in.
export default async function AdminRecoverPage({ searchParams }: PageProps<"/[locale]/admin/recover">) {
  const { [RETURN_PARAM]: next } = await searchParams;
  const locale = (await getLocale()) as Locale;
  // The page the admin first asked for, checked here (no open redirect); else the console.
  const back = safeReturnPath(next, locale);
  const returnPath = back ?? getPathname({ href: "/admin", locale });
  return (
    <SkyShell languageHref={{ pathname: "/admin/recover", query: back ? { [RETURN_PARAM]: back } : {} }}>
      <AdminRecover back={back} returnPath={returnPath} afterSignIn={afterAdminSignIn} />
    </SkyShell>
  );
}
