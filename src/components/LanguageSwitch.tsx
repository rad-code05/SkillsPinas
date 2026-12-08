import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

const LABELS: Record<(typeof routing.locales)[number], string> = {
  en: "EN",
  tl: "TL",
  ceb: "CEB",
};

export async function LanguageSwitch() {
  const locale = await getLocale();
  const t = await getTranslations("Header");

  return (
    <nav aria-label={t("language")} className="flex items-center gap-1">
      {routing.locales.map((l) => {
        const current = l === locale;
        return (
          <Link
            key={l}
            href="/"
            locale={l}
            hrefLang={l}
            aria-current={current ? "true" : undefined}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center px-1 font-heading text-xs font-medium tracking-[.24em] ${
              current
                ? "text-white shadow-[inset_0_-2px_0_var(--color-coral)]"
                : "text-mist hover:text-white"
            }`}
          >
            {LABELS[l]}
          </Link>
        );
      })}
    </nav>
  );
}
