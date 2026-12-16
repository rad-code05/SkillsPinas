/** A page number to show, or a gap ("…") between non-adjacent numbers. */
export type PagerItem = { kind: "page"; page: number } | { kind: "gap"; key: string };

/**
 * The numbers the pager shows (canvas AdminBarangayList): the first and last page,
 * and the current page with one neighbour on each side; "…" where numbers are skipped.
 */
export function pagerWindow(current: number, pageCount: number): PagerItem[] {
  const pages: number[] = [];
  for (let p = 1; p <= pageCount; p++) {
    if (p === 1 || p === pageCount || Math.abs(p - current) <= 1) pages.push(p);
  }
  const items: PagerItem[] = [];
  pages.forEach((p, i) => {
    if (i > 0 && p - pages[i - 1] > 1) items.push({ kind: "gap", key: `gap-${pages[i - 1]}` });
    items.push({ kind: "page", page: p });
  });
  return items;
}
