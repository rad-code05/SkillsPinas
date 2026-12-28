import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { AdminBar } from "@/components/admin/AdminBar";
import { InviteForm } from "@/components/admin/InviteForm";
import { Pager } from "@/components/admin/Pager";
import { SentInvites, type SentInviteRow } from "@/components/admin/SentInvites";
import { Link, redirect } from "@/i18n/navigation";
import { pageFromParam } from "@/server/admin/barangays";
import { canResend, canRevoke, inviteFormData, listInvites, supabaseInviteStore, type SentInvite } from "@/server/admin/invites";
import { currentUserDb, requireRole } from "@/server/auth";

const PATH = "/admin/invites";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminInvites");
  return { title: t("metaTitle") };
}

const BUTTON = "inline-flex h-12 items-center rounded-full bg-coral px-[22px] font-heading text-sm font-semibold text-night hover:bg-[#ff8f73]";

// Canvas AdminInvites (phase=2): the sent invites (slice 2.1.1, `?page=`) and the
// "New invite" card beside them, stacked below 916 px with the list first, as
// drawn. requireRole() sends everyone but a 2-step admin away; the database
// checks app.is_admin() again in every call.
export default async function AdminInvitesPage({ searchParams }: PageProps<"/[locale]/admin/invites">) {
  await requireRole("admin");
  const params = await searchParams;
  const page = pageFromParam(params.page);
  const wantedProvince = Array.isArray(params.province) ? params.province[0] : params.province;
  const t = await getTranslations("AdminInvites");
  const format = await getFormatter();
  const db = await currentUserDb();
  const store = db ? supabaseInviteStore(db) : null;
  const [data, list] = store
    ? await Promise.all([inviteFormData(store, wantedProvince), listInvites(store, page)])
    : [null, { kind: "failed" } as const];
  // A page past the end (old link, or invites were fewer): back to the first page.
  // The province stays in the URL only when it isn't the default (and was understood).
  // When the form couldn't load, "Try again" keeps the province asked for (if it is one).
  const asked = /^\d{10}$/.test(wantedProvince ?? "") ? wantedProvince : undefined;
  const kept = data ? (data.isDefault ? undefined : data.province.code) : asked;
  const keep: Record<string, string> = kept ? { province: kept } : {};
  if (list.kind === "past-end") redirect({ href: { pathname: PATH, query: keep }, locale: await getLocale() });

  const here = { pathname: PATH, query: page > 1 ? { ...keep, page: String(page) } : keep };
  // Philippine time; the year only when it isn't this year (old invites after New Year).
  const manilaYear = (d: Date) => new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Asia/Manila" }).format(d);
  const thisYear = manilaYear(new Date());
  const day = (d: Date) =>
    format.dateTime(d, {
      day: "numeric",
      month: "short",
      year: manilaYear(d) === thisYear ? undefined : "numeric",
      timeZone: "Asia/Manila",
    });
  const toRow = (r: SentInvite): SentInviteRow => ({
    id: r.id,
    fullName: r.fullName,
    email: r.email,
    barangay: r.barangay,
    city: r.city,
    isTest: r.isTest,
    status: r.status,
    canResend: canResend(r.status),
    canRevoke: canRevoke(r.status),
    sent: r.sentAt ? day(r.sentAt) : null,
    // As drawn: a date only while the code is out there (Sent) or has run out (Expired).
    expires: r.status === "sent" || r.status === "expired" ? day(r.expiresAt) : null,
  });

  return (
    <>
      <AdminBar active="invites" languageHref={here} />
      <main className="mx-auto flex max-w-[1240px] flex-col gap-5 px-3.5 pt-[18px] pb-10 min-[481px]:px-6 min-[481px]:pt-7 min-[481px]:pb-14">
        <div>
          <h1 className="font-heading text-[2.5rem] font-semibold leading-[1.05] tracking-[-0.02em] max-[480px]:text-[28px] max-[480px]:leading-[1.15]">
            {t("title")}
            <span className="text-coral">.</span>
          </h1>
          <p className="mt-1 max-w-[680px] text-muted">{t("intro")}</p>
        </div>

        <div className="flex flex-wrap items-start gap-4">
          <section aria-labelledby="sent-invites" className="flex min-w-0 flex-[999_1_560px] flex-col gap-3">
            {/* tabIndex -1: the "Sent invites" links in the form's messages move focus here. */}
            <h2 id="sent-invites" tabIndex={-1} className="font-heading text-[26px] font-semibold tracking-[-0.02em]">
              {t("listTitle")}
            </h2>
            {list.kind === "ok" ? (
              list.total === 0 ? (
                <p className="rounded-[20px] border border-border bg-surface px-5 py-6 text-muted">{t("empty")}</p>
              ) : (
                <>
                  <SentInvites rows={list.rows.map(toRow)} caption={t("caption", { page: list.page, pages: list.pageCount })} />
                  {list.pageCount > 1 && <Pager pathname={PATH} page={list.page} pageCount={list.pageCount} query={keep} />}
                </>
              )
            ) : (
              <div role="alert" className="flex flex-col items-start gap-2.5 rounded-[20px] border-2 border-error bg-surface p-6">
                <h3 className="font-heading text-[22px] font-semibold text-error">
                  {t("listErrorTitle")}
                  <span>.</span>
                </h3>
                <p className="text-muted">{t("pickerErrorText")}</p>
                <Link href={here} className={BUTTON}>
                  {t("tryAgain")}
                </Link>
              </div>
            )}
            <p className="text-xs text-muted">{t("footnote")}</p>
          </section>

          {data ? (
            <section
              aria-labelledby="invite-form-title"
              className="flex min-w-0 flex-[1_1_340px] flex-col gap-3 rounded-[20px] border border-border bg-surface p-5"
            >
              <h2 id="invite-form-title" className="font-heading text-2xl font-semibold tracking-[-0.02em]">
                {t("formTitle")}
              </h2>
              <InviteForm barangays={data.barangays} provinces={data.provinces} province={data.province} listPage={page} />
            </section>
          ) : (
            <section role="alert" className="flex min-w-0 flex-[1_1_340px] flex-col items-start gap-2.5 rounded-[20px] border-2 border-error bg-surface p-6">
              <h2 className="font-heading text-[22px] font-semibold text-error">
                {t("pickerErrorTitle")}
                <span>.</span>
              </h2>
              <p className="text-muted">{t("pickerErrorText")}</p>
              <Link href={here} className={BUTTON}>
                {t("tryAgain")}
              </Link>
            </section>
          )}
        </div>
      </main>
    </>
  );
}
