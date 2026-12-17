import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminBar } from "@/components/admin/AdminBar";
import { InviteForm } from "@/components/admin/InviteForm";
import { Link } from "@/i18n/navigation";
import { inviteFormData, supabaseInviteStore } from "@/server/admin/invites";
import { currentUserDb, requireRole } from "@/server/auth";

const PATH = "/admin/invites";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminInvites");
  return { title: t("metaTitle") };
}

// Canvas AdminInvites (phase=2). Slice 2.1.0 has the "New invite" card; the
// sent-invites list beside it comes in 2.1.1. requireRole() sends everyone but a
// 2-step admin away; the database checks app.is_admin() again in every call.
export default async function AdminInvitesPage() {
  await requireRole("admin");
  const t = await getTranslations("AdminInvites");
  const db = await currentUserDb();
  const data = db ? await inviteFormData(supabaseInviteStore(db)) : null;

  return (
    <>
      <AdminBar active="invites" languageHref={PATH} />
      <main className="mx-auto flex max-w-[1240px] flex-col gap-5 px-3.5 pt-[18px] pb-10 min-[481px]:px-6 min-[481px]:pt-7 min-[481px]:pb-14">
        <div>
          <h1 className="font-heading text-[2.5rem] font-semibold leading-[1.05] tracking-[-0.02em] max-[480px]:text-[28px] max-[480px]:leading-[1.15]">
            {t("title")}
            <span className="text-coral">.</span>
          </h1>
          <p className="mt-1 max-w-[680px] text-muted">{t("intro")}</p>
        </div>

        {data ? (
          <section
            aria-labelledby="invite-form-title"
            className="flex w-full max-w-[480px] flex-col gap-3 rounded-[20px] border border-border bg-surface p-5"
          >
            <h2 id="invite-form-title" className="font-heading text-2xl font-semibold tracking-[-0.02em]">
              {t("formTitle")}
            </h2>
            <InviteForm barangays={data.barangays} province={data.province} />
            <p className="text-xs text-muted">{t("footnote")}</p>
          </section>
        ) : (
          <section role="alert" className="flex flex-col items-start gap-2.5 rounded-[20px] border-2 border-error bg-surface p-6">
            <h2 className="font-heading text-[22px] font-semibold text-error">
              {t("pickerErrorTitle")}
              <span>.</span>
            </h2>
            <p className="text-muted">{t("pickerErrorText")}</p>
            <Link
              href={PATH}
              className="inline-flex h-12 items-center rounded-full bg-coral px-[22px] font-heading text-sm font-semibold text-night hover:bg-[#ff8f73]"
            >
              {t("tryAgain")}
            </Link>
          </section>
        )}
      </main>
    </>
  );
}
