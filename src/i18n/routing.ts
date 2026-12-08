import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  // English, Tagalog, Bisaya (Cebuano).
  locales: ["en", "tl", "ceb"],
  defaultLocale: "en",
});

export type Locale = (typeof routing.locales)[number];
