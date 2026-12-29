import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { BarangayListRow } from "@/server/admin/barangays";
import { StatusChip } from "./StatusChip";
import { TestChip } from "./TestChip";

const HEAD = "border-b border-border py-3 font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted";
const CELL = "border-b border-[#E9EEEF] py-[11px]";
// Each name opens the barangay's page (slice 2.3.1: its application). Its ::after covers
// the whole row or card, so the tap target is the row (44 px rule), with one link per
// row for screen readers. Plain text until hover, as the canvas draws the rows. No
// prefetch: 50 rows of admin pages would each be fetched ahead.
const NAME_LINK =
  "underline-offset-[3px] after:absolute after:inset-0 after:content-[''] hover:text-coral-dark hover:underline";

// Canvas AdminBarangayList: a table from 480 px, cards below (max-[480px] is < 480 px in
// Tailwind 4, so its pair is min-[480px]: at exactly 480 one of them shows, not both).
// Both come from the same rows; only one is shown at a time. Status chips (slice 2.3.0)
// follow the canvas AdminBarangays artboard (AdminBarangayList has no Status column yet).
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
                <th scope="col" className={`${HEAD} w-[32%] px-5`}>
                  {t("colBarangay")}
                </th>
                <th scope="col" className={`${HEAD} w-[26%] px-3`}>
                  {t("colCity")}
                </th>
                <th scope="col" className={`${HEAD} w-[20%] px-3`}>
                  {t("colProvince")}
                </th>
                <th scope="col" className={`${HEAD} w-[22%] px-5`}>
                  {t("colStatus")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="relative hover:bg-field">
                  <th scope="row" className={`${CELL} px-5 text-left font-semibold`}>
                    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                      {/* The city in the name: a screen reader's list of links has many "Poblacion"s. */}
                      <Link href={`/admin/barangays/${r.id}`} prefetch={false} className={NAME_LINK} aria-label={`${r.name}, ${r.city}`}>
                        <span>{r.name}</span>
                      </Link>
                      {r.isTest && <TestChip label={t("testLabel")} />}
                    </span>
                  </th>
                  <td className={`${CELL} px-3`}>{r.city}</td>
                  <td className={`${CELL} px-3 text-muted`}>{r.province}</td>
                  <td className={`${CELL} px-5`}>
                    <StatusChip status={r.status} label={t(`status.${r.status}`)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ul aria-label={label} className="flex flex-col gap-2 min-[480px]:hidden">
        {rows.map((r) => (
          <li key={r.id} className="relative rounded-2xl border border-border bg-surface px-4 py-3 hover:bg-field">
            <strong className="flex flex-wrap items-center gap-x-2 gap-y-1 font-heading text-base font-semibold">
              {/* The city in the name: a screen reader's list of links has many "Poblacion"s. */}
              <Link href={`/admin/barangays/${r.id}`} prefetch={false} className={NAME_LINK} aria-label={`${r.name}, ${r.city}`}>
                <span>{r.name}</span>
              </Link>
              {r.isTest && <TestChip label={t("testLabel")} />}
            </strong>
            <span className="block text-[13px] text-muted">
              {r.city}, {r.province}
            </span>
            <span className="mt-1.5 block">
              <StatusChip status={r.status} label={t(`status.${r.status}`)} />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
