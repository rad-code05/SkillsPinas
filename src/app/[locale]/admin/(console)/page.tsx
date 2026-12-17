import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminBar } from "@/components/admin/AdminBar";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/server/auth";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminConsole");
  return { title: t("metaTitle") };
}

// Canvas AdminHome: the console card, the sections that exist, and what comes next.
export default async function AdminConsolePage() {
  // Signed out → the login page; signed in but not a 2-step admin → signed out
  // with "This account can't open the admin console".
  const admin = await requireRole("admin");
  const t = await getTranslations("AdminConsole");

  return (
    <>
      <AdminBar active="none" languageHref="/admin" />
      <main className="mx-auto flex max-w-[1168px] flex-col gap-5 px-3.5 pt-5 pb-10 min-[481px]:px-6 min-[481px]:pt-8 min-[481px]:pb-14">
        <section
          aria-labelledby="console-title"
          className="flex flex-col items-start gap-2.5 rounded-[20px] border border-border bg-surface p-6"
        >
          <p className="font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted">{t("kicker")}</p>
          <h1 id="console-title" className="font-heading text-[2.5rem] font-semibold leading-[1.05] tracking-[-0.02em] max-[480px]:text-[28px] max-[480px]:leading-[1.15]">
            {t("title")}
            <span className="text-coral">.</span>
          </h1>
          <p className="text-muted">{t("signedInAs", { name: admin.displayName })}</p>
          <span className="inline-flex h-7 items-center rounded-full bg-night px-3 font-heading text-[11px] font-semibold tracking-[.08em] text-white">
            {t("chip")}
          </span>
        </section>

        <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
          <Link
            href="/admin/barangays"
            className="flex flex-col gap-1.5 rounded-[20px] border border-border bg-surface px-6 py-[22px] text-ink hover:border-night"
          >
            <h2 className="flex items-center gap-2.5 font-heading text-[22px] font-semibold">
              <PinIcon />
              {t("barangaysTitle")}
            </h2>
            <span className="text-muted">{t("barangaysText")}</span>
            <span className="mt-1.5 inline-flex items-center gap-1.5 font-heading text-[13px] font-semibold text-night">
              {t("openList")}
              <ArrowIcon />
            </span>
          </Link>
          <Link
            href="/admin/invites"
            className="flex flex-col gap-1.5 rounded-[20px] border border-border bg-surface px-6 py-[22px] text-ink hover:border-night"
          >
            <h2 className="flex items-center gap-2.5 font-heading text-[22px] font-semibold">
              <MailIcon />
              {t("invitesTitle")}
            </h2>
            <span className="text-muted">{t("invitesText")}</span>
            <span className="mt-1.5 inline-flex items-center gap-1.5 font-heading text-[13px] font-semibold text-night">
              {t("openInvites")}
              <ArrowIcon />
            </span>
          </Link>
          <div className="flex flex-col gap-1.5 rounded-[20px] border border-dashed border-field-border bg-field px-6 py-[22px]">
            <h2 className="font-heading text-lg font-semibold">{t("comingTitle")}</h2>
            <p className="text-muted">{t("comingText")}</p>
          </div>
        </div>
      </main>
    </>
  );
}

function PinIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
