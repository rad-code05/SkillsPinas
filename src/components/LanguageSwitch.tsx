import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LOCALE_NAMES, routing } from "@/i18n/routing";

export async function LanguageSwitch() {
  const locale = await getLocale();
  const t = await getTranslations("Header");

  return (
    <nav aria-label={t("language")} className="flex items-center gap-1">
      {routing.locales.map((l) => {
        const current = l === locale;
        return (
          // Always links to the home page for now; keep the current path once there are more pages.
          <Link
            key={l}
            href="/"
            locale={l}
            hrefLang={l}
            lang={l}
            aria-label={LOCALE_NAMES[l].name}
            aria-current={current ? "true" : undefined}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center px-1 font-heading text-xs font-medium tracking-[.24em] ${
              current
                ? "text-white shadow-[inset_0_-2px_0_var(--color-coral)]"
                : "text-mist hover:text-white"
            }`}
          >
            {LOCALE_NAMES[l].code}
          </Link>
        );
      })}
    </nav>
  );
}
