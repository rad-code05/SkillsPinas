import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { Suspense } from "react";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { getPathname } from "@/i18n/navigation";

// Admin pages: never indexed (also X-Robots-Tag in next.config.ts) and always
// rendered per request (Clerk reads the session), so nothing here is cached.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-night" />}>
      <SignInArea>{children}</SignInArea>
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
