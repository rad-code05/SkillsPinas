import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { RECOVER_TAB_PARAM, type RecoverPath, type RecoverTab, type RecoverTexts } from "./recover-tab";

// The two ways back in on a recovery page, as links (not in-page tabs): the address
// names the tab, so the sign-in's "Lost your authenticator?" can open it directly
// and a language switch keeps it.
export function RecoverTabs({
  current,
  query,
  pathname,
  texts,
}: {
  current: RecoverTab;
  query: Record<string, string>;
  pathname: RecoverPath;
  texts: RecoverTexts;
}) {
  const t = useTranslations(`${texts}.tabs` as "AdminRecover.tabs");
  const tabs: { id: RecoverTab; query: Record<string, string> }[] = [
    { id: "password", query },
    { id: "authenticator", query: { ...query, [RECOVER_TAB_PARAM]: "authenticator" } },
  ];
  return (
    <nav aria-label={t("label")} className="-mt-1 flex items-end gap-5 border-b border-border sm:gap-6">
      {tabs.map(({ id, query: tabQuery }) => {
        const on = id === current;
        return (
          <Link
            key={id}
            href={{ pathname, query: tabQuery }}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-11 items-center py-2 font-heading text-xs font-medium uppercase tracking-[.12em] hover:text-ink sm:tracking-[.24em] ${on ? "text-ink shadow-[inset_0_-2px_0_var(--color-coral)]" : "text-muted"}`}
          >
            {t(id)}
          </Link>
        );
      })}
    </nav>
  );
}
