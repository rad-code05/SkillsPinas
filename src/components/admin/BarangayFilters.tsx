"use client";

import Form from "next/form";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "@/i18n/navigation";
import { BARANGAY_STATUSES } from "@/lib/barangay-status";
import type { BarangayFilters as Filters, CityOption, PlaceOption } from "@/server/admin/barangays";
import { useApplyLater } from "./use-apply-later";

const LABEL = "flex flex-col gap-1 text-[13px] font-semibold";
const FIELD = "h-12 rounded-xl border border-field-border px-3 text-[15px]";

// Canvas AdminBarangayList (slice 1.6.1): a GET form, so the filters live in the URL
// (`?q=&province=&city=&status=`) and the server checks them. The dropdowns apply on
// their own, 400 ms after the last change (one navigation while arrowing through a
// closed select, slice 2.3.0); the search applies on the Search button, Enter or the
// phone's search key. One "Clear filters" at a time (user, 2026-12-28): the form's while
// results show, the no-match card's when nothing matches.
// Not remounted after a navigation (that would drop keyboard focus, e.g. while stepping
// through a dropdown with the arrow keys): the fields follow the URL instead (Clear
// filters, back button, language switch).
export function BarangayFilters({
  filters,
  provinces,
  cities,
  showClear,
}: {
  filters: Filters;
  /** The form's "Clear filters": filtered, with results (the no-match card has its own). */
  showClear: boolean;
  provinces: PlaceOption[];
  cities: CityOption[];
}) {
  const t = useTranslations("AdminBarangays");
  const [province, setProvince] = useState(filters.province ?? "");
  const [city, setCity] = useState(filters.city ?? "");
  const [q, setQ] = useState(filters.q ?? "");
  const [status, setStatus] = useState<string>(filters.status ?? "");
  const later = useApplyLater();
  // New filters from the server (any navigation): take them over, during render
  // (React's "adjusting state when a prop changes"), so no stale value is ever shown.
  const urlKey = `${filters.q ?? ""}|${filters.province ?? ""}|${filters.city ?? ""}|${filters.status ?? ""}`;
  const [seenUrlKey, setSeenUrlKey] = useState(urlKey);
  if (urlKey !== seenUrlKey) {
    setSeenUrlKey(urlKey);
    setProvince(filters.province ?? "");
    setCity(filters.city ?? "");
    setQ(filters.q ?? "");
    setStatus(filters.status ?? "");
  }
  // A new URL (Back, Clear filters, language switch) replaces any dropdown change still waiting.
  const { cancel } = later;
  useEffect(() => cancel(), [urlKey, cancel]);
  const shownCities = province ? cities.filter((c) => c.provinceCode === province) : [];
  // The cities come from the server for the province in the URL: City stays off until
  // the chosen province's list has arrived (400 ms plus the round trip).
  const cityReady = province !== "" && province === filters.province;

  const submitSoon = (form: HTMLFormElement | null) => later.schedule(() => form?.requestSubmit());

  const onProvince = (e: ChangeEvent<HTMLSelectElement>) => {
    const form = e.currentTarget.form;
    // The old city belongs to the old province: cleared now, the form is read 400 ms later.
    setProvince(e.currentTarget.value);
    setCity("");
    submitSoon(form);
  };

  const onCity = (e: ChangeEvent<HTMLSelectElement>) => {
    const form = e.currentTarget.form;
    setCity(e.currentTarget.value);
    submitSoon(form);
  };

  const onStatus = (e: ChangeEvent<HTMLSelectElement>) => {
    const form = e.currentTarget.form;
    setStatus(e.currentTarget.value);
    submitSoon(form);
  };

  // Empty fields stay out of the URL (`?q=&city=` reads badly in the address bar).
  // next/form reads the fields right after this handler, so the names come back afterwards.
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    // A search sent while a dropdown change waits: this submit carries both.
    later.cancel();
    const empty = [...e.currentTarget.elements].filter(
      (el): el is HTMLInputElement | HTMLSelectElement =>
        (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && el.name !== "" && el.value.trim() === "",
    );
    for (const el of empty) el.dataset.name = el.name;
    for (const el of empty) el.removeAttribute("name");
    setTimeout(() => {
      for (const el of empty) el.name = el.dataset.name ?? "";
    });
  };

  return (
    <Form
      action=""
      // The target is this page: nothing to prefetch, and a prefetch is one more database call.
      prefetch={false}
      role="search"
      aria-label={t("filterLabel")}
      onSubmit={onSubmit}
      className="flex flex-wrap items-end gap-3 rounded-[20px] border border-border bg-surface px-4 py-3.5"
    >
      <div className="flex flex-[2_1_300px] items-end gap-2">
        <label className={`${LABEL} min-w-0 flex-auto`}>
          {t("searchLabel")}
          <input
            type="search"
            name="q"
            value={q}
            onChange={(e) => {
              // Typing replaces a waiting dropdown change: Search or Enter sends both,
              // and the answer can't overwrite what is being typed.
              later.cancel();
              setQ(e.currentTarget.value);
            }}
            maxLength={100}
            enterKeyHint="search"
            placeholder={t("searchPlaceholder")}
            className={`${FIELD} w-full bg-field px-3.5`}
          />
        </label>
        <button
          type="submit"
          className="inline-flex h-12 flex-none items-center gap-2 rounded-full bg-coral px-5 font-heading text-sm font-semibold text-night hover:bg-[#ff8f73]"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          {t("searchButton")}
        </button>
      </div>

      <label className={`${LABEL} flex-[1_1_180px]`}>
        {t("provinceLabel")}
        <select name="province" value={province} onChange={onProvince} className={`${FIELD} bg-surface`}>
          <option value="">{t("allProvinces")}</option>
          {provinces.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      <label className={`${LABEL} flex-[1_1_200px]`}>
        {t("cityLabel")}
        <select
          name="city"
          value={city}
          onChange={onCity}
          disabled={!cityReady}
          className={`${FIELD} ${cityReady ? "bg-surface" : "bg-field text-muted"}`}
        >
          <option value="">{cityReady ? t("allCities") : t("chooseProvinceFirst")}</option>
          {shownCities.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>

      <label className={`${LABEL} flex-[1_1_180px]`}>
        {t("statusLabel")}
        <select name="status" value={status} onChange={onStatus} className={`${FIELD} bg-surface`}>
          <option value="">{t("allStatuses")}</option>
          {BARANGAY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}`)}
            </option>
          ))}
        </select>
      </label>

      {showClear && (
        <Link
          href="/admin/barangays"
          className="inline-flex h-12 items-center rounded-full border border-night bg-surface px-[18px] font-heading text-[13px] font-semibold text-night hover:bg-field"
        >
          {t("clearFilters")}
        </Link>
      )}
    </Form>
  );
}
