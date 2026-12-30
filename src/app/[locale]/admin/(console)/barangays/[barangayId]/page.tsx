import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { AdminBar } from "@/components/admin/AdminBar";
import { DecideBox } from "@/components/admin/DecideBox";
import { EmailAgain } from "@/components/admin/EmailAgain";
import { StatusChip } from "@/components/admin/StatusChip";
import { TestChip } from "@/components/admin/TestChip";
import { Link } from "@/i18n/navigation";
import { PROOF_KINDS, PROOF_TYPES, REQUIRED_PROOF_KINDS, type ProofKind } from "@/lib/proof-files";
import { RETURN_REASONS, RETURN_REASON_KEY, type ReturnReason } from "@/lib/return-reasons";
import type { BarangayStatus } from "@/lib/barangay-status";
import { dilgDateRange } from "@/lib/dilg-date";
import {
  barangayIdParam,
  proofKindParam,
  readBarangayApplication,
  supabaseAdminApplications,
  type AdminBarangayView,
} from "@/server/admin/applications";
import { currentUserDb, requireRole } from "@/server/auth";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminApplication");
  return { title: t("metaTitle") };
}

const PROBLEMS = ["missing", "mismatch", "failed"] as const;
type Problem = (typeof PROBLEMS)[number];
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// Canvas AdminBarangays (Phase 2), the panel on a page of its own (decision 2026-12-29):
// one barangay, its steps, and the captain's application with each document. Read only
// in slice 2.3.1; Activate in 2.3.2; Return with reasons and "Send the email again" in 2.3.3;
// Reject comes in 2.3.4. The database decides
// who may read it (public.admin_barangay_application); requireRole() sends everyone else
// away first. `?file=<kind>&problem=` comes back from the document route.
export default async function AdminBarangayPage({ params, searchParams }: PageProps<"/[locale]/admin/barangays/[barangayId]">) {
  await requireRole("admin");
  const { barangayId } = await params;
  const id = barangayIdParam(barangayId);
  if (!id) notFound();
  const query = await searchParams;
  const t = await getTranslations("AdminApplication");
  const tList = await getTranslations("AdminBarangays");

  const db = await currentUserDb();
  const result = db ? await readBarangayApplication(supabaseAdminApplications(db), id) : ({ kind: "failed" } as const);
  if (result.kind === "not-found") notFound();

  const here = { pathname: `/admin/barangays/${id}` };
  const fileKind = proofKindParam(first(query.file) ?? "");
  const problemParam = first(query.problem);
  const problem = PROBLEMS.find((p) => p === problemParam);

  return (
    <>
      <AdminBar active="barangays" languageHref={here} />
      <main className="mx-auto flex max-w-[720px] flex-col gap-[18px] px-3.5 pt-[18px] pb-10 min-[481px]:px-6 min-[481px]:pt-7 min-[481px]:pb-14">
        <Link
          href="/admin/barangays"
          className="inline-flex min-h-11 items-center gap-1.5 self-start font-semibold text-night hover:text-coral-dark"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          {t("back")}
        </Link>

        {result.kind === "ok" ? (
          <Panel view={result.view} t={t} statusLabel={tList(`status.${result.view.status}`)} testLabel={tList("testLabel")} file={fileKind && problem ? { kind: fileKind, problem } : null} />
        ) : (
          <section role="alert" className="flex flex-col items-start gap-2.5 rounded-[20px] border-2 border-error bg-surface p-6">
            <h1 className="font-heading text-[22px] font-semibold text-error">
              {t("errorTitle")}
              <span>.</span>
            </h1>
            <p className="text-muted">{t("errorText")}</p>
            <Link
              href={here}
              className="inline-flex h-12 items-center rounded-full bg-coral px-[22px] font-heading text-sm font-semibold text-night hover:bg-[#ff8f73]"
            >
              {t("tryAgain")}
            </Link>
          </section>
        )}
      </main>
    </>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<"AdminApplication">>>;

// How far along the four canvas steps a status is, and whether step 2 came back.
const LEVEL: Record<BarangayStatus, number> = { not_invited: 0, invited: 0, awaiting_check: 1, returned: 1, activated: 2 };
const STEPS = ["joined", "activated", "page", "workers"] as const;

async function Panel({
  view,
  t,
  statusLabel,
  testLabel,
  file,
}: {
  view: AdminBarangayView;
  t: T;
  statusLabel: string;
  testLabel: string;
  file: { kind: ProofKind; problem: Problem } | null;
}) {
  const format = await getFormatter();
  const locale = await getLocale();
  const app = view.application && (view.application.status === "awaiting_check" || view.application.status === "returned") ? view.application : null;
  const level = LEVEL[view.status];
  const returned = view.status === "returned";
  const decision = view.status === "activated" ? view.application?.decision : null;
  const lastReturn = view.application?.lastReturn ?? null;
  const returnRecord = returned ? lastReturn : null;
  // A decision whose email to the captain is tracked (activated or returned).
  const decided = (view.status === "activated" || returned) && view.application?.decision ? view.application : null;
  const reasonList = (reasons: ReturnReason[]) =>
    format.list(RETURN_REASONS.filter((r) => reasons.includes(r)).map((r) => t(`returnForm.reasons.${RETURN_REASON_KEY[r]}`)), { type: "conjunction" });
  const documentList = (kinds: ProofKind[]) => format.list(PROOF_KINDS.filter((k) => kinds.includes(k)).map((k) => t(`documents.${k}`)), { type: "conjunction" });
  const range = dilgDateRange(new Date());
  const day = (iso: string) => nbsp(format.dateTime(new Date(iso), { dateStyle: "medium", timeZone: "Asia/Manila" }));

  return (
    <article className="flex flex-col gap-3.5 rounded-[20px] border border-border bg-surface p-5 text-sm">
      <div>
        <p className="text-xs font-semibold text-muted">{t("place", { city: view.city, province: view.province })}</p>
        <h1 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-heading text-[24px] font-semibold leading-[1.1] min-[481px]:text-[30px] tracking-[-0.02em] [overflow-wrap:anywhere]">
          <span>
            {view.name}
            <span className="text-coral">.</span>
          </span>
          {view.isTest && <TestChip label={testLabel} />}
        </h1>
        <p className="mt-2">
          <StatusChip status={view.status} label={statusLabel} />
        </p>
      </div>

      <ol aria-label={t("stepsLabel")} className="flex flex-col">
        {STEPS.map((step, i) => {
          const done = i < level;
          const bad = returned && i === 1;
          return (
            <li key={step} className="flex items-center gap-3 py-1.5">
              <span
                className={`flex size-[26px] flex-none items-center justify-center rounded-full text-xs font-bold ${
                  done ? "bg-night text-white" : bad ? "border-2 border-error bg-surface text-error" : "border-[1.5px] border-[#6B7C82] bg-surface text-muted"
                }`}
              >
                {done ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                ) : (
                  <span aria-hidden="true">{bad ? "!" : i + 1}</span>
                )}
              </span>
              <span>
                <span className="block font-semibold">
                  {t(`steps.${step}.title`)}
                  <span className="sr-only"> · {done ? t("stepDone") : bad ? t("stepReturned") : t("stepToDo")}</span>
                </span>
                <span className="text-xs text-muted">{bad ? t("steps.activated.returned") : t(`steps.${step}.text`)}</span>
              </span>
            </li>
          );
        })}
      </ol>

      {file && (
        <p role="alert" className="rounded-[14px] border-2 border-error px-3.5 py-3 text-[13px] font-semibold text-error">
          {t(`fileProblem.${file.problem}`, { document: t(`documents.${file.kind}`) })}
        </p>
      )}

      {app ? (
        <section aria-labelledby="application-title" className="flex flex-col gap-2 rounded-[14px] bg-field p-3.5 text-[13px]">
          <h2 id="application-title" className="font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted">
            {t("application")}
          </h2>
          <p>
            <strong className="text-[15px] [overflow-wrap:anywhere]">{app.name}</strong>
            <span className="block text-muted [overflow-wrap:anywhere]">{t("email", { email: app.email })}</span>
          </p>
          {app.attestedAt && (
            <p className="text-muted">
              {t("attested", {
                // No break inside the date ("2:29 / PM" was left alone on a line).
                date: nbsp(format.dateTime(new Date(app.attestedAt), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" })),
              })}
            </p>
          )}
          {view.status === "awaiting_check" && lastReturn?.resentAt && (
            <p className="text-muted">
              {t("resent", { date: day(lastReturn.resentAt), returned: day(lastReturn.returnedAt), reasons: reasonList(lastReturn.reasons) })}
            </p>
          )}
          <ul aria-label={t("documentsLabel")} className="flex flex-col border-t border-border">
            {app.documents.map((d) => (
              <li key={d.kind} className="flex items-center gap-2.5 border-b border-border py-2">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0B2B36" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none">
                  <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                  <path d="M14 3v5h5" />
                </svg>
                <span className="min-w-0 flex-1">
                  <strong className="block">{t(`documents.${d.kind}`)}</strong>
                  <span className="text-xs text-muted">
                    {REQUIRED_PROOF_KINDS.includes(d.kind) ? t("required") : t("optional")}
                    {" · "}
                    {d.type
                      ? t("fileInfo", {
                          type: PROOF_TYPES[d.type].toUpperCase(),
                          // KB under 1 MB, so a small scan never reads "0.0 MB".
                          size: nbsp(
                            d.size < 1024 * 1024
                              ? format.number(Math.max(1, Math.round(d.size / 1024)), { style: "unit", unit: "kilobyte" })
                              : format.number(d.size / 1024 / 1024, { style: "unit", unit: "megabyte", maximumFractionDigits: 1 }),
                          ),
                        })
                      : t("notUploaded")}
                  </span>
                </span>
                {d.type && (
                  // A plain <a>: a route handler, not a page (no client navigation or prefetch).
                  <a
                    href={`/${locale}/admin/barangays/${view.id}/documents/${d.kind}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap font-semibold text-night hover:text-coral-dark"
                  >
                    {t("open")}
                    <span className="sr-only">
                      {" "}
                      {t(`documents.${d.kind}`)} {t("opensNewTab")}
                    </span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
                    </svg>
                  </a>
                )}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">{t("filesNote")}</p>
        </section>
      ) : null}

      {decision && (
        <div className="flex items-start gap-2.5 rounded-[14px] border border-night px-3.5 py-3 text-[13px]">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0B2B36" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-px flex-none">
            <circle cx="12" cy="12" r="9" />
            <path d="M8 12.5l2.5 2.5L16 9.5" />
          </svg>
          <p>
            <strong className="block">
              {(() => {
                const date = day(decision.decidedAt);
                // A date-only value: shown as the calendar day it is, whatever the server's zone.
                const dilg = decision.dilgConfirmedOn
                  ? nbsp(format.dateTime(new Date(`${decision.dilgConfirmedOn}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" }))
                  : "";
                return decision.decidedBy ? t("record.title", { name: decision.decidedBy, date, dilg }) : t("record.titleNoName", { date, dilg });
              })()}
            </strong>
            <span className="text-muted">{t("record.text", { date: day(decision.decidedAt) })}</span>
          </p>
        </div>
      )}

      {returnRecord && (
        <div className="flex items-start gap-2.5 rounded-[14px] border-2 border-error px-3.5 py-3 text-[13px]">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#B3261E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-px flex-none">
            <path d="M9 14L4 9l5-5" />
            <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
          </svg>
          <div className="flex min-w-0 flex-col gap-1">
            <strong className="text-error">
              {returnRecord.returnedBy
                ? t("returnRecord.title", { name: returnRecord.returnedBy, date: day(returnRecord.returnedAt) })
                : t("returnRecord.titleNoName", { date: day(returnRecord.returnedAt) })}
            </strong>
            <span>{t("returnRecord.reasons", { reasons: reasonList(returnRecord.reasons) })}</span>
            <span>{t("returnRecord.documents", { documents: documentList(returnRecord.documents) })}</span>
            {returnRecord.note && <span className="text-muted [overflow-wrap:anywhere] whitespace-pre-line">{t("returnRecord.note", { note: returnRecord.note })}</span>}
          </div>
        </div>
      )}

      {/* Canvas order: the button, then the help line. */}
      {view.status === "not_invited" && (
        <Link
          href="/admin/invites"
          className="inline-flex h-12 items-center self-start rounded-full bg-night px-5 font-heading text-sm font-semibold text-white hover:bg-[#11495A]"
        >
          {t("invite")}
        </Link>
      )}
      {/* Always in this place, so its answer stays on screen after the page refreshes. */}
      {view.application && (
        <DecideBox
          key={view.application.id}
          applicationId={view.application.id}
          canDecide={view.application.status === "awaiting_check"}
          min={range.min}
          max={range.max}
        />
      )}
      {/* Under the decision's answer, which says "Send it again below" (2.3.3 review). */}
      {decided?.decision && <EmailAgain key={decided.decision.decidedAt} applicationId={decided.id} emailed={decided.decision.emailed} />}
      <p className="text-[13px] text-muted">{t(`help.${view.status}`)}</p>
    </article>
  );
}

/** Spaces that must not break a line (a date, "640 kB"). */
const nbsp = (text: string) => text.replace(/ /g, "\u00a0");
