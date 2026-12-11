"use client";

import { useClerk } from "@clerk/nextjs";
import { useLocale, useTranslations } from "next-intl";
import { useLayoutEffect, useState } from "react";
import { getPathname } from "@/i18n/navigation";

export function SignOutButton({ beforeSignOut }: { beforeSignOut: () => Promise<void> }) {
  const t = useTranslations("AdminConsole");
  const locale = useLocale();
  const { signOut } = useClerk();
  const [busy, setBusy] = useState(false);

  // With Cache Components, Next keeps the console alive but hidden after signing
  // out (React <Activity>). Without this, the next sign-in shows the button still
  // "Signing out…" and disabled.
  useLayoutEffect(() => () => setBusy(false), []);

  return (
    <button
      type="button"
      disabled={busy}
      aria-busy={busy}
      onClick={() => {
        setBusy(true);
        // Our part first (it can't fail the sign-out); a failed sign-out (e.g. offline)
        // leaves the admin signed in: let them retry.
        beforeSignOut()
          .catch(() => undefined)
          .then(() => signOut({ redirectUrl: getPathname({ href: "/admin/login", locale }) }))
          .catch(() => setBusy(false));
      }}
      className="inline-flex h-12 items-center justify-center self-start rounded-full border border-night bg-white px-6 font-heading text-sm font-semibold text-night hover:bg-field disabled:opacity-60"
    >
      {busy ? t("signingOut") : t("signOut")}
    </button>
  );
}
