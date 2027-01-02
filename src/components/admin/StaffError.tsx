"use client";

import { useTranslations } from "next-intl";

// When a staff page throws (e.g. the database is unreachable while requireRole()
// looks the person up), show the canvas error card in the visitor's language instead
// of Next's own English page. The detail stays in the server logs (Next sends the
// browser only a digest), so nothing is logged here. Used by the console's and
// Helpdesk home's error.tsx (slice P.2.0), each with its own texts.
export function StaffError({ texts, retry }: { texts: "AdminError" | "HelpdeskHome"; retry: () => void }) {
  const t = useTranslations(texts);

  return (
    <>
      <div className="h-[61px] border-b border-white/14 bg-night" />
      <main className="mx-auto flex max-w-[1168px] flex-col px-3.5 pt-[18px] pb-10 min-[481px]:px-6 min-[481px]:pt-7 min-[481px]:pb-14">
        <section role="alert" className="flex flex-col items-start gap-2.5 rounded-[20px] border-2 border-error bg-surface p-6">
          <h1 className="font-heading text-[22px] font-semibold text-error">
            {t("errorTitle")}
            <span>.</span>
          </h1>
          <p className="text-muted">{t("errorText")}</p>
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
