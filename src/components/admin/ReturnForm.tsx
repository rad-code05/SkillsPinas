"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { returnAction, type ReturnFormState } from "@/app/[locale]/admin/(console)/barangays/[barangayId]/actions";
import { PROOF_KINDS, type ProofKind } from "@/lib/proof-files";
import { RETURN_NOTE_MAX, RETURN_REASONS, RETURN_REASON_KEY, type ReturnReason } from "@/lib/return-reasons";
import type { ReturnField, ReturnResult } from "@/server/admin/return";

// Canvas AdminBarangays, the reason panel (slice 2.3.3): "Why are you returning it? Pick
// one or more." as a labelled checkbox group, then the documents the captain must send
// again (decision 2026-12-30: the canvas's captain screen names documents, the admin's
// panel had no way to), the note (required for "Other") and "Return to captain" /
// Cancel. No second "Are you sure?": the picks are the confirmation, as for Activate.
// Submitted by hand, like ActivateForm, so a refusal keeps the picks and the note.

const INITIAL: ReturnFormState = { seq: 0, result: null };

export function ReturnForm({
  applicationId,
  canReturn,
  onCancel,
}: {
  applicationId: string;
  /** Awaiting check: the panel shows. Otherwise only the last answer, if any. */
  canReturn: boolean;
  onCancel: () => void;
}) {
  const t = useTranslations("AdminApplication.returnForm");
  const tDocs = useTranslations("AdminApplication.documents");
  const ids = { reasons: useId(), documents: useId(), note: useId(), noteHint: useId(), error: useId() };
  const [state, formAction, pending] = useActionState(returnAction, INITIAL);
  const [reasons, setReasons] = useState<ReturnReason[]>([]);
  const [documents, setDocuments] = useState<ProofKind[]>([]);
  const [note, setNote] = useState("");
  const [local, setLocal] = useState<ReturnField | null>(null);
  const [seenSeq, setSeenSeq] = useState(0);
  const firstRef = useRef<HTMLInputElement>(null);
  // Opened from "Return with reasons": the first reason takes the focus (a screen reader
  // reads the group's question with it).
  useEffect(() => {
    if (canReturn) firstRef.current?.focus();
  }, [canReturn]);

  const result = state.result;
  const serverError = result && result.kind !== "returned" && state.seq !== seenSeq ? result : null;
  const errorKey: ErrorKey | null = local ?? (serverError ? (serverError.kind === "invalid" ? serverError.field : ERROR_KEY[serverError.kind]) : null);
  const needNote = reasons.includes("other");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const missing: ReturnField | null =
      reasons.length === 0 ? "reasons" : documents.length === 0 ? "documents" : needNote && !note.trim() ? "note" : null;
    setLocal(missing);
    if (missing) return;
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }
  const edited = () => {
    setLocal(null);
    setSeenSeq(state.seq);
  };
  const toggle = <T,>(list: T[], item: T, on: boolean) => (on ? [...list, item] : list.filter((x) => x !== item));

  if (!canReturn) return <Answer result={result} t={t} />;

  const describedBy = (field: ReturnField) => (errorKey === field ? ids.error : undefined);
  const box = (bad: boolean) => `flex flex-col gap-2 rounded-[14px] px-3.5 py-3 ${bad ? "border-2 border-error" : "border-[1.5px] border-night"}`;

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-3.5">
      <input type="hidden" name="applicationId" value={applicationId} />
      <fieldset className={box(errorKey === "reasons")} aria-describedby={describedBy("reasons")}>
        <legend className="float-left mb-1 w-full text-sm font-semibold">{t("reasonsLegend")}</legend>
        {RETURN_REASONS.map((reason, i) => (
          <label key={reason} className="flex min-h-11 items-center gap-2.5 text-sm">
            <input
              ref={i === 0 ? firstRef : undefined}
              type="checkbox"
              name="reasons"
              value={reason}
              checked={reasons.includes(reason)}
              onChange={(e) => {
                setReasons((list) => toggle(list, reason, e.target.checked));
                edited();
              }}
              aria-invalid={errorKey === "reasons" || undefined}
              className="size-5 flex-none accent-night"
            />
            {t(`reasons.${RETURN_REASON_KEY[reason]}`)}
          </label>
        ))}
      </fieldset>

      <fieldset className={box(errorKey === "documents")} aria-describedby={describedBy("documents")}>
        <legend className="float-left mb-1 w-full text-sm font-semibold">{t("documentsLegend")}</legend>
        {PROOF_KINDS.map((kind) => (
          <label key={kind} className="flex min-h-11 items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              name="documents"
              value={kind}
              checked={documents.includes(kind)}
              onChange={(e) => {
                setDocuments((list) => toggle(list, kind, e.target.checked));
                edited();
              }}
              aria-invalid={errorKey === "documents" || undefined}
              className="size-5 flex-none accent-night"
            />
            {tDocs(kind)}
          </label>
        ))}
      </fieldset>

      <div className="flex flex-col gap-1 text-xs">
        <label htmlFor={ids.note} className="font-semibold">
          {needNote ? t("noteLabelRequired") : t("noteLabel")}
        </label>
        <textarea
          id={ids.note}
          name="note"
          value={note}
          rows={3}
          maxLength={RETURN_NOTE_MAX}
          placeholder={t("notePlaceholder")}
          onChange={(e) => {
            setNote(e.target.value);
            edited();
          }}
          aria-invalid={errorKey === "note" || undefined}
          aria-describedby={[ids.noteHint, errorKey === "note" ? ids.error : ""].filter(Boolean).join(" ")}
          className={`w-full rounded-xl bg-field px-3 py-2.5 text-[15px] font-normal text-ink ${errorKey === "note" ? "border-2 border-error" : "border border-field-border"}`}
        />
        <p id={ids.noteHint} className="text-muted">
          {t("noteHint", { max: RETURN_NOTE_MAX })}
        </p>
      </div>

      {errorKey && (
        <p id={ids.error} role="alert" className="text-[13px] font-semibold text-error">
          {t(`errors.${errorKey}`, { max: RETURN_NOTE_MAX })}
        </p>
      )}

      <div className="flex flex-col gap-2.5 min-[481px]:flex-row min-[481px]:flex-wrap">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-12 items-center justify-center rounded-full bg-error px-6 font-heading text-sm font-semibold text-white hover:bg-[#9a1f18] disabled:cursor-wait disabled:opacity-70 min-[481px]:min-w-[220px]"
        >
          {pending ? t("submitting") : t("submit")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          className="inline-flex h-12 items-center justify-center rounded-full border border-night bg-surface px-6 font-heading text-sm font-semibold text-night hover:bg-field disabled:opacity-60"
        >
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}

type Refusal = Exclude<ReturnResult["kind"], "returned" | "invalid">;
/** Message keys are letters only (the translation sheet's rule). */
const ERROR_KEY = { "wrong-state": "wrongState", "not-found": "notFound", failed: "failed" } as const satisfies Record<Refusal, string>;
type ErrorKey = ReturnField | (typeof ERROR_KEY)[Refusal];

/** After the page moved on: what happened (as ActivateForm's answer; it takes focus). */
function Answer({ result, t }: { result: ReturnResult | null; t: ReturnType<typeof useTranslations<"AdminApplication.returnForm">> }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus(), []);
  if (!result) return null;
  if (result.kind !== "returned") {
    if (result.kind !== "wrong-state") return null;
    return (
      <p ref={ref} tabIndex={-1} role="alert" className="rounded-[14px] border-2 border-error px-3.5 py-3 text-[13px] font-semibold text-error">
        {t("errors.wrongState")}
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
