"use client";

import { useClerk } from "@clerk/nextjs";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { getPathname } from "@/i18n/navigation";

export function SignOutButton() {
  const t = useTranslations("AdminConsole");
  const locale = useLocale();
  const { signOut } = useClerk();
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      disabled={busy}
      aria-busy={busy}
      onClick={() => {
        setBusy(true);
        void signOut({ redirectUrl: getPathname({ href: "/admin/login", locale }) });
      }}
      className="inline-flex h-12 items-center justify-center self-start rounded-full border border-night bg-white px-6 font-heading text-sm font-semibold text-night hover:bg-field disabled:opacity-60"
    >
      {busy ? t("signingOut") : t("signOut")}
    </button>
  );
}
