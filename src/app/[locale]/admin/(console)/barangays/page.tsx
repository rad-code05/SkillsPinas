import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { AdminBar } from "@/components/admin/AdminBar";
import { BarangayFilters } from "@/components/admin/BarangayFilters";
import { BarangayList } from "@/components/admin/BarangayList";
import { Pager } from "@/components/admin/Pager";
import { Link, redirect } from "@/i18n/navigation";
import {
  filtersFromParams,
  isFiltered,
  listBarangaysForAdmin,
  listQuery,
  pageFromParam,
  placeOptions,
  resolveFilters,
  supabaseAdminBarangays,
  supabasePlaces,
} from "@/server/admin/barangays";
import { currentUserDb, requireRole } from "@/server/auth";

const PATH = "/admin/barangays";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminBarangays");
  return { title: t("metaTitle") };
}

// Canvas AdminBarangayList: the list, its pages, and the filters and search in the URL
// (`?q=&province=&city=&status=&page=`, checked here; bad values are dropped quietly). The
// database decides who may read it (public.admin_list_barangays); requireRole() sends
// everyone else away first.
export default async function AdminBarangaysPage({ searchParams }: PageProps<"/[locale]/admin/barangays">) {
  await requireRole("admin");
  const params = await searchParams;
  const page = pageFromParam(params.page);
  const t = await getTranslations("AdminBarangays");

  const db = await currentUserDb();
  const asked = filtersFromParams(params);
  const places = db ? await placeOptions(supabasePlaces(db), asked) : null;
  // Without the places the filters can't be checked: show the error rather than guess.
  const filters = places ? resolveFilters(asked, places) : {};
  const result =
    db && places ? await listBarangaysForAdmin(supabaseAdminBarangays(db), page, filters) : ({ kind: "failed" } as const);
  // A page past the end (old link, or the list got shorter): back to the first page, same filters.
  if (result.kind === "past-end") redirect({ href: { pathname: PATH, query: listQuery(filters) }, locale: await getLocale() });

  const here = { pathname: PATH, query: listQuery(filters, page) };
  const cityName = places?.cities.find((c) => c.code === filters.city)?.name;
  const provinceName = places?.provinces.find((p) => p.code === filters.province)?.name;

  return (
    <>
      <AdminBar active="barangays" languageHref={here} />
      <main className="mx-auto flex max-w-[1168px] flex-col gap-[18px] px-3.5 pt-[18px] pb-10 min-[481px]:px-6 min-[481px]:pt-7 min-[481px]:pb-14">
        <div>
          <p className="mb-1.5 font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted">
            {/* The chosen province, or all of them (slice 2.2.7: more than one province is loaded). */}
            {provinceName ?? t("allProvinces")}
          </p>
          <h1 className="font-heading text-[2.625rem] font-semibold leading-[1.05] tracking-[-0.02em] max-[480px]:text-[28px] max-[480px]:leading-[1.15]">
            {t("title")}
            <span className="text-coral">.</span>
          </h1>
          <p className="mt-1.5 text-muted">{t("intro")}</p>
        </div>

        {places && (
          <BarangayFilters
            filters={filters}
            provinces={places.provinces}
            cities={places.cities}
            showClear={isFiltered(filters) && result.kind === "ok"}
          />
        )}

        {result.kind === "ok" ? (
          <>
            {/* A live region that stays mounted: the new count is read out after each filter change. */}
            <p role="status" className="text-[13px] text-muted">
              {t.rich(cityName ? "showingIn" : "showing", {
                from: result.from,
                to: result.to,
                total: result.total,
                place: cityName ?? "",
                b: (chunks) => <strong className="text-ink">{chunks}</strong>,
              })}
            </p>
            <BarangayList rows={result.rows} page={result.page} pageCount={result.pageCount} />
            <Pager pathname={PATH} page={result.page} pageCount={result.pageCount} query={listQuery(filters)} />
          </>
        ) : result.kind === "no-match" ? (
          <section aria-live="polite" className="flex flex-col items-start gap-2.5 rounded-[20px] border border-border bg-surface px-6 py-8">
            <h2 className="font-heading text-[22px] font-semibold [overflow-wrap:anywhere]">
              {/* A search alone names its words; with a status (or places only) the filters
                  together match nothing, so the title says that (slice 2.3.0 review). */}
              {filters.q !== undefined && filters.status === undefined
                ? t("noMatchTitle", { term: filters.q })
                : t("noMatchFilters")}
              <span className="text-coral">.</span>
            </h2>
            <p className="text-muted">
              {/* "Check the spelling" only when there is something spelled. */}
              {filters.q !== undefined ? t("noMatchText", { total: result.total }) : t("noMatchFiltersText", { total: result.total })}
            </p>
            <Link
              href={PATH}
              className="inline-flex h-12 items-center rounded-full bg-coral px-[22px] font-heading text-sm font-semibold text-night hover:bg-[#ff8f73]"
            >
              {t("clearFilters")}
            </Link>
          </section>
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
