"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { activateAction, type ActivateFormState } from "@/app/[locale]/admin/(console)/barangays/[barangayId]/actions";
import type { ActivateField, ActivateResult } from "@/server/admin/activate";

// Canvas AdminBarangays, the decide box (slice 2.3.2): the tick "Office confirmed with
// DILG on", the date, and "Activate barangay". The tick and the date are the
// confirmation (user, 2026-12-29: no second dialog). The browser checks both before
// sending; the server and the database decide. Submitted by hand (as InviteForm): a
// form action would reset the form, so a refusal would clear the tick and the date. The page keeps this component in the
// same place after the activation, so its answer ("Activated…", or the email warning)
// stays on screen once the page has refreshed to the activated record. "Return with
// reasons" sits beside Activate (slice 2.3.3); DecideBox swaps in the return panel.

const INITIAL: ActivateFormState = { seq: 0, result: null };

export function ActivateForm({
  applicationId,
  canActivate,
  min,
  max,
  onReturn,
  returnLabel,
  focusReturn,
}: {
  applicationId: string;
  /** Awaiting check: the form shows. Otherwise only the last answer, if any. */
  canActivate: boolean;
  /** The date field's range, YYYY-MM-DD (src/lib/dilg-date.ts). */
  min: string;
  max: string;
  /** The decide box's second action, "Return with reasons" (slice 2.3.3; DecideBox). */
  onReturn?: () => void;
  returnLabel?: string;
  /** Back from the return panel (Cancel): the focus goes to "Return with reasons" again. */
  focusReturn?: boolean;
}) {
  const t = useTranslations("AdminApplication.activate");
  const returnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusReturn) returnRef.current?.focus();
  }, [focusReturn]);
  const ids = { tick: useId(), hint: useId(), date: useId(), dateHint: useId(), error: useId() };
  const [state, formAction, pending] = useActionState(activateAction, INITIAL);
  const [ticked, setTicked] = useState(false);
  const [date, setDate] = useState("");
  // A browser-side error, cleared by the next edit; the server's answer is kept per `seq`.
  const [local, setLocal] = useState<ActivateField | null>(null);
  const [seenSeq, setSeenSeq] = useState(0);

  const result = state.result;
  const serverError = result && result.kind !== "activated" && state.seq !== seenSeq ? result : null;
  const errorKey: ErrorKey | null = local ?? (serverError ? (serverError.kind === "invalid" ? serverError.field : ERROR_KEY[serverError.kind]) : null);
  const badTick = errorKey === "dilgConfirmed";
  const badDate = errorKey === "dilgDate" || errorKey === "badDate";

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const missing: ActivateField | null = !ticked ? "dilgConfirmed" : !date ? "dilgDate" : null;
    setLocal(missing);
    if (missing) return;
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }
  const edited = () => {
    setLocal(null);
    setSeenSeq(state.seq);
  };

  if (!canActivate) return <Answer result={result} t={t} />;

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-3.5">
      <input type="hidden" name="applicationId" value={applicationId} />
      <div className={`flex flex-col gap-2.5 rounded-[14px] px-3.5 py-3 ${errorKey ? "border-2 border-error" : "border-[1.5px] border-night"}`}>
        <div className="flex items-start gap-2.5">
          <input
            id={ids.tick}
            type="checkbox"
            name="dilgConfirmed"
            checked={ticked}
            onChange={(e) => {
              setTicked(e.target.checked);
              edited();
            }}
            aria-invalid={badTick || undefined}
            aria-describedby={[ids.hint, badTick ? ids.error : ""].filter(Boolean).join(" ")}
            className="mt-px size-5 flex-none accent-night"
          />
          {/* The hint is outside the label: it is the description, not part of the name. */}
          <div>
            <label htmlFor={ids.tick} className="text-balance text-sm font-semibold">
              {t("dilgLabel")}
            </label>
            <p id={ids.hint} className="text-xs text-muted">
              {t("dilgHint")}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-1 text-xs">
          <label htmlFor={ids.date} className="font-semibold">
            {t("dateLabel")}
          </label>
          <input
            id={ids.date}
            type="date"
            name="dilgDate"
            value={date}
            min={min}
            max={max}
            onChange={(e) => {
              setDate(e.target.value);
              edited();
            }}
            aria-invalid={badDate || undefined}
            aria-describedby={[ids.dateHint, badDate ? ids.error : ""].filter(Boolean).join(" ")}
            className={`h-11 w-full max-w-[220px] rounded-xl bg-field px-3 text-[15px] font-normal text-ink ${badDate ? "border-2 border-error" : "border border-field-border"}`}
          />
          <p id={ids.dateHint} className="text-muted">
            {t("dateHint")}
          </p>
        </div>
        {errorKey && (
          <p id={ids.error} role="alert" className="text-[13px] font-semibold text-error">
            {t(`errors.${errorKey}`)}
          </p>
        )}
      </div>
      {/* Canvas order: Activate, then Return with reasons (red outline). */}
      <div className="flex flex-col gap-2.5 min-[481px]:flex-row min-[481px]:flex-wrap">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-12 items-center justify-center rounded-full bg-coral px-6 font-heading text-sm font-semibold text-night hover:bg-[#ff8f73] disabled:cursor-wait disabled:bg-[#ffb7a5] min-[481px]:min-w-[220px]"
        >
          {pending ? t("submitting") : t("submit")}
        </button>
        {onReturn && returnLabel ? (
          <button
            ref={returnRef}
            type="button"
            onClick={onReturn}
            disabled={pending}
            className="inline-flex h-12 items-center justify-center rounded-full border border-error bg-surface px-6 font-heading text-sm font-semibold text-error hover:bg-[#FDF3F2] disabled:opacity-60"
          >
            {returnLabel}
          </button>
        ) : null}
      </div>
    </form>
  );
}

type Refusal = Exclude<ActivateResult["kind"], "activated" | "invalid">;
/** Message keys are letters only (the translation sheet's rule). */
const ERROR_KEY = { "bad-date": "badDate", "wrong-state": "wrongState", "not-found": "notFound", "captain-taken": "captainTaken", failed: "failed" } as const satisfies Record<Refusal, string>;
type ErrorKey = ActivateField | (typeof ERROR_KEY)[Refusal];

/**
 * After the page moved on: what happened. A status for success; an alert for the email
 * warning, or when another admin decided first (the page then shows their decision).
 * It takes focus: the form with the focused button is gone, and a live region that
 * arrives with its text already in it is often not read out.
 */
function Answer({ result, t }: { result: ActivateResult | null; t: ReturnType<typeof useTranslations<"AdminApplication.activate">> }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus(), []);
  if (!result) return null;
  if (result.kind !== "activated") {
    if (result.kind !== "wrong-state" && result.kind !== "captain-taken") return null;
    return (
      <p ref={ref} tabIndex={-1} role="alert" className="rounded-[14px] border-2 border-error px-3.5 py-3 text-[13px] font-semibold text-error">
        {t(`errors.${ERROR_KEY[result.kind]}`)}
      </p>
    );
  }
  return result.emailed ? (
    <p ref={ref} tabIndex={-1} role="status" className="text-[13px] font-semibold text-night">
      {t("done")}
    </p>
  ) : (
    <p ref={ref} tabIndex={-1} role="alert" className="rounded-[14px] border-2 border-error px-3.5 py-3 text-[13px] font-semibold text-error">
      {t("doneNoEmail")}
    </p>
  );
}
