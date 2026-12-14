import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { LanguageSwitch, type LanguageHref } from "@/components/LanguageSwitch";
import { Link } from "@/i18n/navigation";

// Dusk sky page frame: header (icon + wordmark, language switch), main, footer.
// The sunset stays in the bottom 200px and main keeps its text above it, so body
// text never sits on the light peach (4.5:1 or better on any screen height).
export async function SkyShell({ children, languageHref }: { children: React.ReactNode; languageHref?: LanguageHref }) {
  const header = await getTranslations("Header");
  const footer = await getTranslations("Footer");

  return (
    <div className="on-dark flex min-h-dvh flex-col bg-[linear-gradient(180deg,var(--color-night)_0%,var(--color-teal-2)_35%,var(--color-teal-3)_calc(100%-200px),var(--color-sunset-1)_calc(100%-90px),var(--color-sunset-2)_100%)] text-white">
      <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-5 sm:px-8">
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

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-start gap-5 px-5 pt-8 pb-36 sm:px-8 sm:pt-16">
        {children}
      </main>

      <footer className="on-light mx-auto w-full max-w-6xl px-5 py-6 font-heading text-xs uppercase tracking-[.24em] text-night sm:px-8">
        {footer("tagline")}
      </footer>
    </div>
  );
}
