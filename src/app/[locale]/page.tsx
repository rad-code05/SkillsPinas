import { getTranslations } from "next-intl/server";
import { SkyShell } from "@/components/SkyShell";

export default async function HomePage() {
  const t = await getTranslations("Home");

  return (
    <SkyShell>
      <p className="font-heading text-xs font-medium uppercase tracking-[.28em] text-mist">
        {t("kicker")}
      </p>
      <h1 className="max-w-3xl font-heading text-[2rem] font-bold leading-[1.02] tracking-[-0.03em] text-balance sm:text-6xl">
        {t("title")}
        <span className="text-coral">.</span>
      </h1>
      <p className="max-w-xl text-lg text-white">{t("lead")}</p>
      <p className="w-fit rounded-full border border-white/30 bg-night/70 px-4 py-2 text-sm text-white">
        {t("status")}
      </p>
    </SkyShell>
  );
}
