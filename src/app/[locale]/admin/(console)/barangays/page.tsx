import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { AdminBar } from "@/components/admin/AdminBar";
import { BarangayList } from "@/components/admin/BarangayList";
import { Pager } from "@/components/admin/Pager";
import { Link, redirect } from "@/i18n/navigation";
import { listBarangaysForAdmin, pageFromParam, supabaseAdminBarangays } from "@/server/admin/barangays";
import { currentUserDb, requireRole } from "@/server/auth";

const PATH = "/admin/barangays";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminBarangays");
  return { title: t("metaTitle") };
}

// Canvas AdminBarangayList (slice 1.6.0: the list and its pages; filters, search
// and the empty state's wording come in 1.6.1). The database decides who may read
// it (public.admin_list_barangays); requireRole() sends everyone else away first.
export default async function AdminBarangaysPage({ searchParams }: PageProps<"/[locale]/admin/barangays">) {
  await requireRole("admin");
  const page = pageFromParam((await searchParams).page);
  const t = await getTranslations("AdminBarangays");

  const db = await currentUserDb();
  const result = db ? await listBarangaysForAdmin(supabaseAdminBarangays(db), page) : ({ kind: "failed" } as const);
  // A page past the end (old link, or the list got shorter): back to the first page.
  if (result.kind === "past-end") redirect({ href: PATH, locale: await getLocale() });

  const here = { pathname: PATH, query: page > 1 ? { page: String(page) } : {} };

  return (
    <>
      <AdminBar active="barangays" languageHref={here} />
      <main className="mx-auto flex max-w-[1168px] flex-col gap-[18px] px-3.5 pt-[18px] pb-10 min-[481px]:px-6 min-[481px]:pt-7 min-[481px]:pb-14">
        <div>
          <p className="mb-1.5 font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted">{t("kicker")}</p>
          <h1 className="font-heading text-[2.625rem] font-semibold leading-[1.05] tracking-[-0.02em] max-[480px]:text-[28px] max-[480px]:leading-[1.15]">
            {t("title")}
            <span className="text-coral">.</span>
          </h1>
          <p className="mt-1.5 text-muted">{t("intro")}</p>
        </div>

        {result.kind === "ok" ? (
          <>
            <p className="text-[13px] text-muted">
              {t.rich("showing", {
                from: result.from,
                to: result.to,
                total: result.total,
                b: (chunks) => <strong className="text-ink">{chunks}</strong>,
              })}
            </p>
            <BarangayList rows={result.rows} page={result.page} pageCount={result.pageCount} />
            <Pager pathname={PATH} page={result.page} pageCount={result.pageCount} />
          </>
        ) : result.kind === "empty" ? (
          <section className="rounded-[20px] border border-border bg-surface px-6 py-8">
            <h2 className="font-heading text-[22px] font-semibold">
              {t("emptyTitle")}
              <span className="text-coral">.</span>
            </h2>
          </section>
        ) : (
          <section role="alert" className="flex flex-col items-start gap-2.5 rounded-[20px] border-2 border-error bg-surface p-6">
            <h2 className="font-heading text-[22px] font-semibold text-error">
              {t("errorTitle")}
              <span>.</span>
            </h2>
            <p className="text-muted">{t("errorText")}</p>
            <Link
              href={here}
              className="inline-flex h-12 items-center rounded-full bg-coral px-[22px] font-heading text-sm font-semibold text-night hover:bg-[#ff8f73]"
            >
              {t("tryAgain")}
            </Link>
          </section>
        )}

        <p className="text-xs text-muted">{t("source")}</p>
      </main>
    </>
  );
}
