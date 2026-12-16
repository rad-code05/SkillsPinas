import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

// Signed-in admin pages: light surface under the night admin bar (canvas AdminHome,
// AdminBarangayList). Each page checks requireRole("admin") itself (a layout isn't
// re-run on client navigation) and draws its own AdminBar, which needs the page's
// address for the language switch. The fallback is the static shell.
export default function ConsoleLayout({ children }: LayoutProps<"/[locale]/admin">) {
  return (
    <div className="on-light min-h-dvh bg-field text-sm leading-[1.5] text-ink">
      <Suspense fallback={<ConsoleLoading />}>{children}</Suspense>
    </div>
  );
}

async function ConsoleLoading() {
  const t = await getTranslations("AdminBar");
  return (
    <>
      <div className="h-[61px] border-b border-white/14 bg-night" />
      <p role="status" className="sr-only">
        {t("loading")}
      </p>
    </>
  );
}
