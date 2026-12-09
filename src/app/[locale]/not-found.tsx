import { getTranslations } from "next-intl/server";
import { SkyShell } from "@/components/SkyShell";
import { Link } from "@/i18n/navigation";

export default async function NotFoundPage() {
  const t = await getTranslations("NotFound");

  return (
    <SkyShell>
      <p className="font-heading text-xs font-medium uppercase tracking-[.28em] text-mist">
        404
      </p>
      <h1 className="max-w-3xl font-heading text-[2rem] font-bold leading-[1.02] tracking-[-0.03em] text-balance sm:text-6xl">
        {t("title")}
        <span className="text-coral">.</span>
      </h1>
      <p className="max-w-xl text-lg text-white">{t("body")}</p>
      <Link
        href="/"
        className="inline-flex min-h-12 w-fit items-center rounded-full bg-coral px-6 font-heading text-sm font-semibold text-night hover:bg-[#ff8f73]"
      >
        {t("back")}
      </Link>
    </SkyShell>
  );
}
