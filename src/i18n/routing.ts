import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  // English, Tagalog, Bisaya (Cebuano).
  locales: ["en", "tl", "ceb"],
  defaultLocale: "en",
  // "/" always opens English (docs/decisions.md, 2026-12-08). Phones in the Philippines usually
  // send "fil-PH", which would not match "tl" anyway; people pick their language.
  localeDetection: false,
  // No NEXT_LOCALE cookie: the language lives in the URL, so a cookie would only
  // store data we never read (Data Privacy Act: collect only what is needed).
  localeCookie: false,
});

export type Locale = (typeof routing.locales)[number];

// Each language's name in that language: the same in every locale, so not in messages.
export const LOCALE_NAMES: Record<Locale, { code: string; name: string }> = {
  en: { code: "EN", name: "English" },
  tl: { code: "TL", name: "Tagalog" },
  ceb: { code: "CEB", name: "Bisaya" },
};
