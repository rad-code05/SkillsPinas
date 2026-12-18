import { getLocale } from "next-intl/server";
import { Suspense } from "react";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { getPathname } from "@/i18n/navigation";

// The captain join signs people up (story 2.2), so Clerk is loaded here as in the
// admin area. A session that still has to set up 2-step comes back to the join.
export default function JoinLayout({ children }: LayoutProps<"/[locale]/join">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-night" />}>
      <SignInArea>{children}</SignInArea>
    </Suspense>
  );
}

async function SignInArea({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return <AuthProvider loginPath={getPathname({ href: "/join", locale })}>{children}</AuthProvider>;
}
