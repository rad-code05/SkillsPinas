import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { getPathname } from "@/i18n/navigation";

// Helpdesk pages (slice P.2.0): a staff sign-in area like /admin (same CSP in
// next.config.ts, same proxy rules in src/proxy.ts). Its members sign in at the admin
// login, so Clerk's sign-in and 2-step setup paths are the admin login's. Never
// indexed; rendered per request (Clerk reads the session). Each page checks
// requireRole() itself (a layout isn't re-run on client navigation) and draws its
// own bar, which needs the page's address for the language switch.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function HelpdeskLayout({ children }: LayoutProps<"/[locale]/helpdesk">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-night" />}>
      <SignInArea>
        <div className="on-light min-h-dvh bg-field text-sm leading-[1.5] text-ink">
          <Suspense fallback={<HelpdeskLoading />}>{children}</Suspense>
        </div>
      </SignInArea>
    </Suspense>
  );
}

async function SignInArea({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const login = getPathname({ href: "/admin/login", locale });
  return (
    <AuthProvider loginPath={login} setupPath={login}>
      {children}
    </AuthProvider>
  );
}

async function HelpdeskLoading() {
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
