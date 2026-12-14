import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { SkyShell } from "@/components/SkyShell";
import { requireRole } from "@/server/auth";
import { beforeAdminSignOut } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminConsole");
  return { title: t("metaTitle") };
}

export default async function AdminConsolePage() {
  // Signed out → the login page; signed in but not a 2-step admin → signed out
  // with "This account can't open the admin console".
  const admin = await requireRole("admin");
  const t = await getTranslations("AdminConsole");

  return (
    <SkyShell languageHref="/admin">
      <section aria-labelledby="console-title" className="on-light flex max-w-xl flex-col gap-5 rounded-[20px] bg-surface p-6 text-ink shadow-[0_24px_60px_rgba(11,43,54,.35)] sm:p-8">
        <p className="font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted">{t("kicker")}</p>
        <h1 id="console-title" className="font-heading text-[2rem] font-semibold leading-tight tracking-[-0.02em]">
          {t("title")}
          <span className="text-coral">.</span>
        </h1>
        <p className="text-muted">{t("signedInAs", { name: admin.displayName })}</p>
        <span className="inline-flex h-7 items-center self-start rounded-full bg-night px-3 font-heading text-[11px] font-semibold tracking-[.08em] text-white">
          {t("chip")}
        </span>
        <p className="text-muted">{t("next")}</p>
        <SignOutButton beforeSignOut={beforeAdminSignOut} />
      </section>
    </SkyShell>
  );
}
