import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminBar } from "@/components/admin/AdminBar";
import { requireRole } from "@/server/auth";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("HelpdeskHome");
  return { title: t("metaTitle") };
}

// Canvas Helpdesk (slice P.2.0): the title card and an empty queue. The counts, tabs
// and search come with the queue in P.4, when there are workers to count.
export default async function HelpdeskHomePage() {
  // A helpdesk member, or an admin (who can do all the helpdesk does). Signed out →
  // the admin login; anyone else → signed out with "not allowed".
  const member = await requireRole(["helpdesk", "admin"]);
  const t = await getTranslations("HelpdeskHome");
  const isAdmin = member.roles.includes("admin");

  return (
    <>
      <AdminBar active="none" languageHref="/helpdesk" variant={isAdmin ? "admin" : "helpdesk"} />
      <main className="mx-auto flex max-w-[1168px] flex-col gap-5 px-3.5 pt-5 pb-10 min-[481px]:px-6 min-[481px]:pt-8 min-[481px]:pb-14">
        <section
          aria-labelledby="helpdesk-title"
          className="flex flex-col items-start gap-2.5 rounded-[20px] border border-border bg-surface p-6"
        >
          <p className="font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted">{t("kicker")}</p>
          <h1 id="helpdesk-title" className="font-heading text-[2.5rem] font-semibold leading-[1.05] tracking-[-0.02em] max-[480px]:text-[28px] max-[480px]:leading-[1.15]">
            {t("title")}
            <span className="text-coral">.</span>
          </h1>
          <p className="text-muted [overflow-wrap:anywhere]">{t("signedInAs", { name: member.displayName })}</p>
          <span className="inline-flex h-7 items-center rounded-full bg-night px-3 font-heading text-[11px] font-semibold tracking-[.08em] text-white">
            {isAdmin ? t("chipAdmin") : t("chip")}
          </span>
        </section>

        <section
          aria-labelledby="queue-empty"
          className="flex flex-col items-center gap-2 rounded-[20px] border border-dashed border-field-border bg-surface px-6 py-10 text-center"
        >
          <InboxIcon />
          <h2 id="queue-empty" className="font-heading text-lg font-semibold">
            {t("emptyTitle")}
          </h2>
          <p className="max-w-[46ch] text-muted">{t("emptyText")}</p>
        </section>
      </main>
    </>
  );
}

function InboxIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-muted">
      <path d="M22 12h-6l-2 3h-4l-2-3H2" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </svg>
  );
}
