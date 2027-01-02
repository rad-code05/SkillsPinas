import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { LanguageSwitch, type LanguageHref } from "@/components/LanguageSwitch";
import { Link } from "@/i18n/navigation";
import { beforeAdminSignOut } from "@/server/auth/admin-actions";

// Canvas AdminBar with phase=2, and the HelpdeskBar as its helpdesk variant (slice
// P.2.0: one bar, one phone layout): only the sections that exist (no dead links),
// the language switch and Sign out. More sections join as their stories ship (the
// helpdesk's Queue and Workers in P.4, Reviews in P.8).
// Below 1024 px (phones, m-* frames, tablets; user 2026-12-18: one row did not fit
// at 768 px in tl and ceb, so the admin bar breaks at lg, the sky header at md):
// logo on row 1, languages + Sign out (right) on row 2,
// the sections on row 3 (canvas 1797424318-7d09).
const SECTIONS = [{ key: "barangays", href: "/admin/barangays" }] as const;
const VARIANTS = {
  admin: { home: "/admin", homeLabel: "home", label: "label", sections: SECTIONS },
  helpdesk: { home: "/helpdesk", homeLabel: "helpdeskHome", label: "helpdeskLabel", sections: [] },
} as const;

export type AdminSection = (typeof SECTIONS)[number]["key"] | "none";

export async function AdminBar({
  active,
  languageHref,
  variant = "admin",
}: {
  active: AdminSection;
  languageHref: LanguageHref;
  /** Whose bar: the admin's, or the helpdesk's (HelpdeskBar on the canvas). */
  variant?: keyof typeof VARIANTS;
}) {
  const t = await getTranslations("AdminBar");
  const bar = VARIANTS[variant];
  const sections: readonly (typeof SECTIONS)[number][] = bar.sections;

  return (
    <header className="on-dark border-b border-white/14 bg-night text-white">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 lg:gap-x-[22px] lg:gap-y-2 lg:py-2 sm:px-6">
        <Link
          href={bar.home}
          aria-label={`skillspinas. ${t(bar.homeLabel)}`}
          className="inline-flex min-h-11 items-center gap-2.5 font-heading text-[21px] font-semibold tracking-[-0.01em] text-white"
        >
          <Image src="/brand-icon.svg" alt="" width={36} height={36} />
          <span aria-hidden="true">
            skillspinas<span className="text-coral">.</span>
          </span>
        </Link>
        <span className="border-l border-white/28 pl-3.5 font-heading text-[11px] font-medium uppercase tracking-[.24em] text-mist">
          {t(bar.label)}
        </span>
        {sections.length > 0 && (
          <nav aria-label={t("nav")} className="flex flex-1 flex-wrap gap-x-[18px] lg:flex-nowrap font-heading text-[13px] font-medium max-lg:order-3 max-lg:basis-full">
            {sections.map((s) => {
              const current = s.key === active;
              return (
                <Link
                  key={s.key}
                  href={s.href}
                  aria-current={current ? "page" : undefined}
                  className={`inline-flex min-h-11 min-w-11 items-center whitespace-nowrap ${
                    current ? "text-white shadow-[inset_0_-2px_0_var(--color-coral)]" : "text-mist hover:text-white"
                  }`}
                >
                  {t(s.key)}
                </Link>
              );
            })}
          </nav>
        )}
        {/* No sections (the helpdesk until P.4): this spacer takes the nav's place, so
            languages + Sign out still sit at the right edge on wide screens. */}
        {sections.length === 0 && <span aria-hidden="true" className="hidden flex-1 lg:block" />}
        {/* Below 1024 px: a forced break, so languages + Sign out always share row 2. */}
        <span aria-hidden="true" className="hidden h-0 basis-full max-lg:block" />
        <LanguageSwitch href={languageHref} />
        <div className="flex max-lg:ml-auto">
          <SignOutButton beforeSignOut={beforeAdminSignOut} tone="dark" />
        </div>
      </div>
    </header>
  );
}
