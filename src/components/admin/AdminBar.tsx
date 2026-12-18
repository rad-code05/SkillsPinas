import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { LanguageSwitch, type LanguageHref } from "@/components/LanguageSwitch";
import { Link } from "@/i18n/navigation";
import { beforeAdminSignOut } from "@/server/auth/admin-actions";

// Canvas AdminBar with phase=2: only the sections that exist (no dead links),
// the language switch and Sign out. More sections join as their phases ship.
// Below 768 px (phones, m-* frames; one rule with the sky header, user 2026-12-18):
// logo on row 1, languages + Sign out (right) on row 2,
// the sections on row 3 (canvas 1797424318-7d09).
const SECTIONS = [
  { key: "barangays", href: "/admin/barangays" },
  { key: "invites", href: "/admin/invites" },
] as const;

export type AdminSection = (typeof SECTIONS)[number]["key"] | "none";

export async function AdminBar({ active, languageHref }: { active: AdminSection; languageHref: LanguageHref }) {
  const t = await getTranslations("AdminBar");

  return (
    <header className="on-dark border-b border-white/14 bg-night text-white">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 md:gap-x-[22px] md:gap-y-2 md:py-2 sm:px-6">
        <Link
          href="/admin"
          aria-label={`skillspinas. ${t("home")}`}
          className="inline-flex min-h-11 items-center gap-2.5 font-heading text-[21px] font-semibold tracking-[-0.01em] text-white"
        >
          <Image src="/brand-icon.svg" alt="" width={36} height={36} />
          <span aria-hidden="true">
            skillspinas<span className="text-coral">.</span>
          </span>
        </Link>
        <span className="border-l border-white/28 pl-3.5 font-heading text-[11px] font-medium uppercase tracking-[.24em] text-mist">
          {t("label")}
        </span>
        <nav aria-label={t("nav")} className="flex flex-1 flex-wrap gap-x-[18px] md:flex-nowrap font-heading text-[13px] font-medium max-md:order-3 max-md:basis-full">
          {SECTIONS.map((s) => {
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
        {/* Below 768 px: a forced break, so languages + Sign out always share row 2. */}
        <span aria-hidden="true" className="hidden h-0 basis-full max-md:block" />
        <LanguageSwitch href={languageHref} />
        <div className="flex max-md:ml-auto">
          <SignOutButton beforeSignOut={beforeAdminSignOut} tone="dark" />
        </div>
      </div>
    </header>
  );
}
