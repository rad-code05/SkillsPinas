import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { AdminSignIn } from "@/components/auth/AdminSignIn";
import { SkyShell } from "@/components/SkyShell";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { RETURN_PARAM, safeReturnPath } from "@/server/auth/return-path";
import { afterAdminSignIn, checkAdminAccount } from "./actions";
import { SignInLogo } from "@/components/auth/SignInLogo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminLogin");
  return { title: t("metaTitle") };
}

export default async function AdminLoginPage({ searchParams }: PageProps<"/[locale]/admin/login">) {
  const { reason, [RETURN_PARAM]: next } = await searchParams;
  const locale = (await getLocale()) as Locale;
  // The staff page asked for, checked here (no open redirect); else the console. The
  // sign-in's server action picks the person's home from their roles (slice P.2.0).
  const back = safeReturnPath(next, locale);
  const returnPath = back ?? getPathname({ href: "/admin", locale });
  // Messages that survive a language switch: "Please sign in again" and "Your
  // authenticator is set up".
  const keptReason = reason === "expired" || reason === "authenticator-set-up" ? reason : null;
  return (
    // Switching language keeps the page to return to (each language's login reads it
    // in its own language) and the message.
    <SkyShell languageHref={{ pathname: "/admin/login", query: languageQuery(back, keptReason) }}>
      <AdminSignIn
        logo={<SignInLogo />}
        notAllowed={reason === "not-allowed"}
        expired={reason === "expired"}
        authenticatorSetUp={reason === "authenticator-set-up"}
        recoverHref={{ pathname: "/admin/recover", query: languageQuery(back, null) }}
        returnPath={returnPath}
        checkAdminAccount={checkAdminAccount}
        afterSignIn={afterAdminSignIn.bind(null, locale, back)}
      />
    </SkyShell>
  );
}

function languageQuery(back: string | null, reason: string | null): Record<string, string> {
  return { ...(back ? { [RETURN_PARAM]: back } : {}), ...(reason ? { reason } : {}) };
}
