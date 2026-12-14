import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export type RecoverTab = "password" | "authenticator";

/** The `tab` value in the address for each tab ("Forgot password" is the default, with none). */
export const RECOVER_TAB_PARAM = "tab";

export function recoverTabFrom(value: string | string[] | undefined): RecoverTab {
  return value === "authenticator" ? "authenticator" : "password";
}

// The two ways back in on the admin recovery page, as links (not in-page tabs):
// the address names the tab, so the login's "Lost your authenticator?" can open
// it directly and a language switch keeps it.
export function RecoverTabs({ current, query }: { current: RecoverTab; query: Record<string, string> }) {
  const t = useTranslations("AdminRecover.tabs");
  const tabs: { id: RecoverTab; query: Record<string, string> }[] = [
    { id: "password", query },
    { id: "authenticator", query: { ...query, [RECOVER_TAB_PARAM]: "authenticator" } },
  ];
  return (
    <nav aria-label={t("label")} className="-mt-1 flex gap-6 border-b border-border">
      {tabs.map(({ id, query: tabQuery }) => {
        const on = id === current;
        return (
          <Link
            key={id}
            href={{ pathname: "/admin/recover", query: tabQuery }}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-11 items-center py-2 font-heading text-xs font-medium uppercase tracking-[.24em] hover:text-ink ${on ? "text-ink shadow-[inset_0_-2px_0_var(--color-coral)]" : "text-muted"}`}
          >
            {t(id)}
          </Link>
        );
      })}
    </nav>
  );
}
