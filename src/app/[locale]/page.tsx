import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { Link } from "@/i18n/navigation";

export default async function HomePage() {
  const t = await getTranslations("Home");
  const header = await getTranslations("Header");
  const footer = await getTranslations("Footer");

  return (
    <div className="flex min-h-dvh flex-col bg-[linear-gradient(180deg,var(--color-night)_0%,var(--color-teal-2)_38%,var(--color-teal-3)_58%,var(--color-sunset-1)_82%,var(--color-sunset-2)_100%)] text-white">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <Link
          href="/"
          aria-label={header("home")}
          className="inline-flex min-h-11 items-center gap-3 font-heading text-2xl font-semibold tracking-[-0.01em] text-white"
        >
          <Image src="/brand-icon.svg" alt="" width={40} height={40} priority />
          <span aria-hidden="true">
            skillspinas<span className="text-coral">.</span>
          </span>
        </Link>
        <LanguageSwitch />
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-6 px-5 pb-16 sm:px-8">
        <p className="font-heading text-xs font-medium uppercase tracking-[.28em] text-mist">
          {t("kicker")}
        </p>
        <h1 className="max-w-3xl font-heading text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-balance sm:text-6xl">
          {t("title")}
          <span className="text-coral">.</span>
        </h1>
        <p className="max-w-xl text-lg text-[#E4F0F2]">{t("lead")}</p>
        <p className="w-fit rounded-full border border-white/30 px-4 py-2 text-sm text-white">
          {t("status")}
        </p>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-5 py-6 font-heading text-xs uppercase tracking-[.24em] text-night sm:px-8">
        {footer("tagline")}
      </footer>
    </div>
  );
}
