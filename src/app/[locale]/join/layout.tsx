import { getLocale } from "next-intl/server";
import { Suspense } from "react";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { getPathname } from "@/i18n/navigation";

// The captain join signs people up (story 2.2), so Clerk is loaded here as in the
// admin area. No task URL: the join sets up 2-step on its own screens.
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
