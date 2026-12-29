import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { LanguageSwitch, type LanguageHref } from "@/components/LanguageSwitch";
import { Link } from "@/i18n/navigation";

// The captain applicant's bar (canvas CaptainStatus header, slice 2.2.3): logo,
// "Captain application · barangay, city", My application, the language switch and
// Sign out. Built like the admin bar; an activated captain's says "Barangay captain"
// (slice 2.3.2); "Barangay page" joins with the page itself (2.5).
export async function CaptainBar({ place, languageHref, captain = false }: { place: string; languageHref: LanguageHref; captain?: boolean }) {
  const t = await getTranslations("CaptainApplication.bar");
  return (
    <header className="on-dark border-b border-white/14 bg-night text-white">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 sm:px-6 lg:gap-x-[22px] lg:gap-y-2 lg:py-2">
        <Link
          href="/"
          aria-label={`skillspinas. ${t("home")}`}
          className="inline-flex min-h-11 items-center gap-2.5 font-heading text-[21px] font-semibold tracking-[-0.01em] text-white"
        >
          <Image src="/brand-icon.svg" alt="" width={36} height={36} />
          <span aria-hidden="true">
            skillspinas<span className="text-coral">.</span>
          </span>
        </Link>
        <span className="border-l border-white/28 pl-3.5 font-heading text-[11px] font-medium uppercase tracking-[.24em] text-mist wrap-anywhere">
          {captain ? t("captainLabel") : t("label")}
          {place ? ` · ${place}` : null}
        </span>
        <nav aria-label={t("nav")} className="flex flex-1 flex-wrap gap-x-[18px] font-heading text-[13px] font-medium max-lg:order-3 max-lg:basis-full">
          <Link
            href="/captain/application"
            aria-current="page"
            className="inline-flex min-h-11 items-center whitespace-nowrap text-white shadow-[inset_0_-2px_0_var(--color-coral)]"
          >
            {t("application")}
          </Link>
        </nav>
        <span aria-hidden="true" className="hidden h-0 basis-full max-lg:block" />
        <LanguageSwitch href={languageHref} />
        <div className="flex max-lg:ml-auto">
          <SignOutButton tone="dark" signedOutPath="/sign-in" />
        </div>
      </div>
    </header>
  );
}
