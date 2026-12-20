import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { Suspense } from "react";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { getPathname } from "@/i18n/navigation";

// The general sign-in (slice 2.2.3; captains so far): Clerk is loaded here, and a
// session that still has to set up 2-step is sent back here to do it.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function SignInLayout({ children }: LayoutProps<"/[locale]/sign-in">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-night" />}>
      <SignInArea>{children}</SignInArea>
    </Suspense>
  );
}

async function SignInArea({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const login = getPathname({ href: "/sign-in", locale });
  return (
    <AuthProvider loginPath={login} setupPath={login}>
      {children}
    </AuthProvider>
  );
}
