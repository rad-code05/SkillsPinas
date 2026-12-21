"use client";

import { useClerk } from "@clerk/nextjs";
import { useLocale, useTranslations } from "next-intl";
import { useLayoutEffect, useState } from "react";
import { getPathname } from "@/i18n/navigation";

// "light": on a white card; "dark": in the night admin bar (canvas AdminBar).
const TONES = {
  light: "h-12 border-night bg-white px-6 text-sm text-night hover:bg-field",
  dark: "h-11 border-white/35 bg-transparent px-[18px] text-[13px] text-white hover:bg-white/10",
} as const;

export function SignOutButton({
  beforeSignOut = async () => {},
  tone = "light",
  signedOutPath = "/admin/login",
}: {
  beforeSignOut?: () => Promise<void>;
  tone?: keyof typeof TONES;
  /** Where the browser lands once signed out: the admin's sign-in, or the general one. */
  signedOutPath?: "/admin/login" | "/sign-in";
}) {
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
          .then(() => signOut({ redirectUrl: getPathname({ href: signedOutPath, locale }) }))
          .catch(() => setBusy(false));
      }}
      className={`inline-flex items-center justify-center self-start rounded-full border font-heading font-semibold disabled:opacity-60 ${TONES[tone]}`}
    >
      {busy ? t("signingOut") : t("signOut")}
    </button>
  );
}
