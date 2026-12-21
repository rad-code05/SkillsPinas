"use client";

import { useTranslations } from "next-intl";

// When a captain's page throws (e.g. the database is unreachable while My application
// reads the application), show the error card in the visitor's language instead of
// Next's own English page (2.2.3 review). Built like the admin console's; the detail
// stays in the server logs (Next sends the browser only a digest), so nothing is
// logged here.
export default function CaptainError({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("CaptainApplication.error");

  return (
    <>
      <div className="h-[61px] border-b border-white/14 bg-night" />
      <main className="mx-auto flex max-w-3xl flex-col px-4 py-8 sm:px-6 sm:py-10">
        <section role="alert" className="flex flex-col items-start gap-2.5 rounded-[20px] border-2 border-error bg-surface p-6">
          <h1 className="font-heading text-[22px] font-semibold text-error">
            {t("title")}
            <span>.</span>
          </h1>
          <p className="text-muted">{t("text")}</p>
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex h-12 items-center rounded-full bg-coral px-[22px] font-heading text-sm font-semibold text-night hover:bg-[#ff8f73]"
          >
            {t("tryAgain")}
          </button>
        </section>
      </main>
    </>
  );
}
