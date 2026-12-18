import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Skyline } from "@/components/brand/Skyline";
import { LanguageSwitch, type LanguageHref } from "@/components/LanguageSwitch";
import { Link } from "@/i18n/navigation";

// Dusk sky page frame (canvas: ThemeDusk, Join): header (icon + wordmark, language
// switch), main, and the drawn skyline along the bottom. The sunset stays in the
// bottom 200px behind the skyline, and main keeps its text above both, so body text
// never sits on the light peach (4.5:1 or better on any screen height).
// Below 768 px the language switch always takes its own row under the logo (user,
// 2026-12-18): the same in every language and on every phone width.
export async function SkyShell({ children, languageHref }: { children: React.ReactNode; languageHref?: LanguageHref }) {
  const header = await getTranslations("Header");

  return (
    <div className="on-dark relative flex min-h-dvh flex-col bg-[linear-gradient(180deg,var(--color-night)_0%,var(--color-teal-2)_35%,var(--color-teal-3)_calc(100%-200px),var(--color-sunset-1)_calc(100%-90px),var(--color-sunset-2)_100%)] text-white">
      <header className="mx-auto flex w-full max-w-[90rem] flex-col items-start gap-y-1 px-5 py-5 sm:px-8 md:flex-row md:items-center md:justify-between lg:px-14">
        <Link
          href="/"
          aria-label={header("home")}
          className="inline-flex min-h-11 shrink-0 items-center gap-3 font-heading text-2xl font-semibold tracking-[-0.01em] text-white"
        >
          <Image src="/brand-icon.svg" alt="" width={40} height={40} preload />
          <span aria-hidden="true">
            skillspinas<span className="text-coral">.</span>
          </span>
        </Link>
        <LanguageSwitch href={languageHref} />
      </header>

      {/* Bottom padding: the skyline (max(150px, 14.6vw)) plus 30 px, and at least 240 px so
          text always stays above the 200 px sunset band (contrast), as on the canvas Main. */}
      <main className="mx-auto flex w-full max-w-[90rem] flex-1 flex-col justify-start gap-5 px-5 pt-8 pb-[max(240px,calc(14.6vw+30px))] sm:px-8 sm:pt-16 lg:px-14">
        {children}
      </main>

      <Skyline className="pointer-events-none absolute inset-x-0 bottom-0 block h-[max(150px,14.6vw)] w-full" />
    </div>
  );
}
