import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { CaptainBar } from "@/components/captain/CaptainBar";
import { ReturnedDocuments } from "@/components/captain/ReturnedDocuments";
import { getPathname, Link } from "@/i18n/navigation";
import { RETURN_REASONS, RETURN_REASON_KEY } from "@/lib/return-reasons";
import { REQUIRED_PROOF_KINDS, type ProofType } from "@/lib/proof-files";
import { currentUserDb, requireApplicantOrCaptain } from "@/server/auth";
import { readOwnApplication, type ApplicationStatus, type ApplicationView } from "@/server/join/application";

// My application (canvas CaptainStatus; slice 2.2.3): the captain applicant's own
// application. Unfinished (the join's steps, "Upload your documents") and waiting
// ("What happens next", "What you sent"); activated (slice 2.3.2: "Next: set up your
// barangay page", its button comes with the page in 2.5); returned (slice 2.3.3:
// "What to fix", the admin's note and the named documents sent again). The rejected
// screen comes with Reject (2.3.4); until then it shows its title only. Signed out →
// the general sign-in; anyone else → signed out there.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("CaptainApplication");
  return { title: t("metaTitle") };
}

const TYPE_LABEL: Record<ProofType, string> = { "image/jpeg": "JPG", "image/png": "PNG", "application/pdf": "PDF" };
const CHIP: Record<ApplicationStatus, string> = {
  unfinished: "border-error bg-surface text-error",
  awaiting_check: "border-sun-light-bg bg-sun-wash text-ink",
  returned: "border-error bg-surface text-error",
  rejected: "border-error bg-error text-white",
  activated: "border-night bg-night text-white",
};
const JOIN_STEPS = ["invite", "password", "authenticator", "backup", "documents"] as const;

export default async function CaptainApplicationPage() {
  const who = await requireApplicantOrCaptain();
  const userId = who.kind === "applicant" ? who.applicant.id : who.captain.id;
  const db = await currentUserDb();
  const application = db ? await readOwnApplication(db, userId) : null;
  const t = await getTranslations("CaptainApplication");
  if (!application) {
    // No application at all (e.g. a captain made by hand, not through a join).
    return (
      <>
        <CaptainBar place="" languageHref="/captain/application" />
        <main className="mx-auto max-w-3xl px-4 py-10">
          <p role="alert">{t("unavailable")}</p>
        </main>
      </>
    );
  }
  const place = t("bar.place", { barangay: application.barangay, city: application.city });
  return (
    <>
      <CaptainBar place={place} languageHref="/captain/application" captain={application.status === "activated"} />
      <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-8 sm:px-6 sm:py-10">
        <Heading application={application} />
        {application.status === "unfinished" ? <Unfinished /> : null}
        {application.status === "awaiting_check" ? <Waiting application={application} /> : null}
        {application.status === "returned" ? <Returned application={application} /> : null}
        {application.status === "activated" ? <Activated /> : null}
        <p className="text-[13px] text-muted">{t("footer")}</p>
      </main>
    </>
  );
}

async function Heading({ application }: { application: ApplicationView }) {
  const t = await getTranslations("CaptainApplication");
  const format = await getFormatter();
  const status = application.status;
  // Activated: the day it was activated; returned: the day it came back; the others: when it was sent.
  const date =
    status === "activated" || status === "returned"
      ? application.decidedAt
        ? format.dateTime(new Date(application.decidedAt), { dateStyle: "medium", timeZone: "Asia/Manila" })
        : ""
      : application.submittedAt
        ? format.dateTime(new Date(application.submittedAt), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" })
        : "";
  return (
    <div className="flex flex-col items-start gap-2.5">
      <p className="font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted">{t("kicker", { barangay: application.barangay })}</p>
      <h1 className="font-heading text-[28px] font-bold leading-[1.1] tracking-[-0.02em] text-ink sm:text-[40px]">
        {t(`${status}.title`, { barangay: application.barangay })}
        <span className="text-coral">.</span>
      </h1>
      <p className="max-w-2xl text-[15px] text-muted text-pretty">{t(`${status}.lead`, { date, barangay: application.barangay })}</p>
      <span className={`rounded-full border px-3 py-1 font-heading text-[11px] font-semibold tracking-[.08em] ${CHIP[status]}`}>{t(`${status}.chip`)}</span>
    </div>
  );
}

async function Unfinished() {
  const t = await getTranslations("CaptainApplication");
  return (
    <section aria-labelledby="unfinished-heading" className="flex flex-col gap-4 rounded-[20px] border border-border bg-surface p-5 sm:p-6">
      <h2 id="unfinished-heading" className="font-heading text-lg font-semibold text-ink">
        {t("unfinished.heading")}
      </h2>
      <ol className="flex flex-col">
        {JOIN_STEPS.map((step) => {
          const done = step !== "documents";
          return (
            <li key={step} className="flex items-center gap-3 border-b border-border py-2.5 last:border-b-0">
              <span
                aria-hidden="true"
                className={`flex size-6 shrink-0 items-center justify-center rounded-full ${done ? "bg-night" : "border-2 border-error bg-surface"}`}
              >
                {done ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                ) : null}
              </span>
              <span className="flex-1 font-semibold text-ink">{t(`unfinished.steps.${step}`)}</span>
              <span className={done ? "text-muted" : "font-semibold text-error"}>{done ? t("unfinished.done") : t("unfinished.todo")}</span>
            </li>
          );
        })}
      </ol>
      <p className="text-[13px] text-muted">{t("unfinished.fileRules")}</p>
      <Link
        href="/join"
        className="inline-flex min-h-[52px] items-center justify-center py-3 text-center leading-tight self-start rounded-full bg-coral px-6 font-heading text-[15px] font-semibold text-night hover:brightness-95"
      >
        {t("unfinished.upload")}
      </Link>
    </section>
  );
}

async function Waiting({ application }: { application: ApplicationView }) {
  const t = await getTranslations("CaptainApplication");
  const tJoin = await getTranslations("JoinCaptain");
  const format = await getFormatter();
  return (
    <>
      <section aria-labelledby="next-heading" className="flex flex-col gap-3 rounded-[20px] border border-border bg-surface p-5 sm:p-6">
        <h2 id="next-heading" className="font-heading text-lg font-semibold text-ink">
          {t("awaiting_check.nextHeading")}
        </h2>
        <ol className="flex flex-col border-t border-border">
          {(["check", "result", "setup"] as const).map((item, index) => (
            <li key={item} className="flex items-baseline gap-3 border-b border-border py-2.5 text-sm text-ink">
              <span aria-hidden="true" className="font-heading text-[13px] font-semibold text-coral-dark">
                {index + 1}
              </span>
              {tJoin(`sent.next.${item}`)}
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="sent-heading" className="flex flex-col gap-3 rounded-[20px] border border-border bg-surface p-5 sm:p-6">
        <h2 id="sent-heading" className="font-heading text-lg font-semibold text-ink">
          {t("awaiting_check.sentHeading")}
        </h2>
        <ul className="flex flex-col">
          {application.documents.map((doc) => {
            const required = REQUIRED_PROOF_KINDS.includes(doc.kind);
            return (
              <li key={doc.kind} className="flex items-center gap-3 border-b border-border py-3 last:border-b-0">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0B2B36" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                  <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                  <path d="M14 3v5h5" />
                </svg>
                <span className="flex min-w-0 flex-col">
                  <strong className="text-sm text-ink">
                    {tJoin(`documents.kinds.${doc.kind}.title`)} ({required ? t("required") : t("optional")})
                  </strong>
                  <span className="text-xs text-muted">
                    {doc.state === "sent"
                      ? t("awaiting_check.docSent", {
                          type: TYPE_LABEL[doc.type],
                          size: format.number(Math.max(0.1, doc.size / 1_000_000), { maximumFractionDigits: 1, minimumFractionDigits: 1 }),
                        })
                      : t("awaiting_check.docNotSent")}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

/** Returned (canvas CaptainStatus): what to fix, the admin's note, the documents to send again. */
async function Returned({ application }: { application: ApplicationView }) {
  const t = await getTranslations("CaptainApplication");
  const locale = await getLocale();
  const last = application.lastReturn;
  return (
    <>
      {last ? (
        <section aria-labelledby="fix-heading" className="flex flex-col gap-3 rounded-[20px] border-2 border-error bg-surface p-5 sm:p-6">
          <h2 id="fix-heading" className="font-heading text-[22px] font-semibold text-error">
            {t("returned.fixHeading")}
          </h2>
          <ul className="flex flex-col gap-1.5">
            {/* The same fixed order as the admin's record, whatever order they were stored in. */}
            {RETURN_REASONS.filter((reason) => last.reasons.includes(reason)).map((reason) => (
              <li key={reason} className="flex items-start gap-2 text-[15px] font-semibold text-ink">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#B3261E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 8v4M12 16h.01" />
                </svg>
                {t(`returned.reasons.${RETURN_REASON_KEY[reason]}`)}
              </li>
            ))}
          </ul>
          {last.note ? (
            <div className="flex flex-col gap-1 rounded-xl bg-field p-3">
              <h3 className="font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted">{t("returned.noteHeading")}</h3>
              <p className="whitespace-pre-line text-sm text-ink">{last.note}</p>
            </div>
          ) : null}
        </section>
      ) : null}
      <section aria-labelledby="resend-heading" className="flex flex-col gap-3 rounded-[20px] border border-border bg-surface p-5 sm:p-6">
        <h2 id="resend-heading" className="font-heading text-lg font-semibold text-ink">
          {t("returned.docsHeading")}
        </h2>
        <ReturnedDocuments
          barangay={application.barangay}
          documents={application.documents}
          named={last?.documents ?? []}
          signInHref={getPathname({ href: "/sign-in", locale })}
        />
      </section>
    </>
  );
}

/** The activated captain's next step (canvas CaptainStatus, activated). */
async function Activated() {
  const t = await getTranslations("CaptainApplication");
  return (
    <section aria-labelledby="setup-heading" className="on-dark flex flex-col gap-3 rounded-[20px] bg-night p-5 text-white sm:p-6">
      <h2 id="setup-heading" className="font-heading text-[22px] font-semibold tracking-[-0.02em] sm:text-2xl">
        {t("activated.nextHeading")}
        <span className="text-coral">.</span>
      </h2>
      <p className="text-mist">{t("activated.nextText")}</p>
    </section>
  );
}
