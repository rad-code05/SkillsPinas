import { getTranslations } from "next-intl/server";
import type { BarangayListRow } from "@/server/admin/barangays";
import { TestChip } from "./TestChip";

const HEAD = "border-b border-border py-3 font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted";
const CELL = "border-b border-[#E9EEEF] py-[11px]";

// Canvas AdminBarangayList: a table from 480 px, cards below (max-[480px] is < 480 px in
// Tailwind 4, so its pair is min-[480px]: at exactly 480 one of them shows, not both).
// Both come from the same rows; only one is shown at a time. No status and no row link
// since slice P.1.0: the captain flow that gave a barangay a status and an application page
// is archived (the helpdesk queue replaces it in P.4).
export async function BarangayList({ rows, page, pageCount }: { rows: BarangayListRow[]; page: number; pageCount: number }) {
  const t = await getTranslations("AdminBarangays");
  const label = t("caption", { page, pages: pageCount });

  return (
    <>
      <section className="overflow-hidden rounded-[20px] border border-border bg-surface max-[480px]:hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm [&_tbody_tr:last-child>*]:border-b-0">
            <caption className="sr-only">{label}</caption>
            <thead>
              <tr className="text-left">
                <th scope="col" className={`${HEAD} w-[40%] px-5`}>
                  {t("colBarangay")}
                </th>
                <th scope="col" className={`${HEAD} w-[32%] px-3`}>
                  {t("colCity")}
                </th>
                <th scope="col" className={`${HEAD} w-[28%] px-5`}>
                  {t("colProvince")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className={`${CELL} px-5 text-left font-semibold`}>
                    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>{r.name}</span>
                      {r.isTest && <TestChip label={t("testLabel")} />}
                    </span>
                  </th>
                  <td className={`${CELL} px-3`}>{r.city}</td>
                  <td className={`${CELL} px-5 text-muted`}>{r.province}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ul aria-label={label} className="flex flex-col gap-2 min-[480px]:hidden">
        {rows.map((r) => (
          <li key={r.id} className="rounded-2xl border border-border bg-surface px-4 py-3">
            <strong className="flex flex-wrap items-center gap-x-2 gap-y-1 font-heading text-base font-semibold">
              <span>{r.name}</span>
              {r.isTest && <TestChip label={t("testLabel")} />}
            </strong>
            <span className="block text-[13px] text-muted">
              {r.city}, {r.province}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
