import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { Suspense } from "react";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { getPathname } from "@/i18n/navigation";

// The captain's pages (My application, slice 2.2.3; the desk later): light surface
// under the night bar, never indexed, rendered per request (Clerk reads the session).
// Each page checks who is signed in itself.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function CaptainLayout({ children }: LayoutProps<"/[locale]/captain">) {
  return (
    <div className="on-light min-h-dvh bg-field text-sm leading-[1.5] text-ink">
      <Suspense fallback={<div className="h-[61px] border-b border-white/14 bg-night" />}>
        <SignInArea>{children}</SignInArea>
      </Suspense>
    </div>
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
