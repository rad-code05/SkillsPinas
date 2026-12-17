import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { pagerWindow } from "./pager-window";

// Canvas AdminBarangayList pager (also the sent invites, slice 2.1.1): links (every page has its own address), numbers
// with "…" on wider screens, "Page X of Y" up to 560 px: Previous + 5 numbers + 2 "…" + Next
// need about 480 px and wrapped to two lines just above the 480 px phone breakpoint.
export async function Pager({
  pathname,
  page,
  pageCount,
  query = {},
}: {
  pathname: "/admin/barangays" | "/admin/invites";
  page: number;
  pageCount: number;
  /** Filters to keep on every page link (without `page`). */
  query?: Record<string, string>;
}) {
  const t = await getTranslations("Pager");
  const href = (p: number) => ({ pathname, query: p > 1 ? { ...query, page: String(p) } : query });
  const pill = "inline-flex h-11 items-center justify-center rounded-full border font-heading text-[13px] font-semibold";

  const step = (target: number, label: string, off: boolean) =>
    off ? (
      // A link that can't be followed: read as "link, disabled", never focusable.
      <span role="link" aria-disabled="true" className={`${pill} border-border bg-surface px-4 text-muted`}>
        {label}
      </span>
    ) : (
      <Link href={href(target)} className={`${pill} border-night bg-surface px-4 text-night hover:bg-field`}>
        {label}
      </Link>
    );

  return (
    <nav aria-label={t("pages")} className="flex flex-wrap items-center justify-center gap-1.5">
      {step(page - 1, t("previous"), page <= 1)}
      <span className="flex items-center gap-1.5 max-[560px]:hidden">
        {pagerWindow(page, pageCount).map((item) =>
          item.kind === "gap" ? (
            <span key={item.key} aria-hidden="true" className="min-w-5 text-center text-muted">
              …
            </span>
          ) : (
            <Link
              key={item.page}
              href={href(item.page)}
              aria-label={t("pageLabel", { page: item.page })}
              aria-current={item.page === page ? "page" : undefined}
              className={`${pill} min-w-11 ${
                item.page === page ? "border-night bg-night text-white" : "border-border bg-surface text-night hover:bg-field"
              }`}
            >
              {item.page}
            </Link>
          ),
        )}
      </span>
      <span className="px-1.5 font-heading text-[13px] font-semibold min-[561px]:hidden">{t("pageOf", { page, pages: pageCount })}</span>
      {step(page + 1, t("next"), page >= pageCount)}
    </nav>
  );
}
