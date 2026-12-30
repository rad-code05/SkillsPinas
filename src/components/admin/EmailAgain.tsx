"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef, type FormEvent } from "react";
import { emailAgainAction, type EmailAgainState } from "@/app/[locale]/admin/(console)/barangays/[barangayId]/actions";

// "Send the email again" (slice 2.3.3): under an activation or return record whose
// email to the captain didn't go out (it failed, or the admin's answer was lost after
// the database committed: 2.3.2's review). The server sends the same email with the same
// idempotency key, so the captain never gets two copies of one send. The page keeps this
// in place after the refresh, so "The email to the captain was sent." stays on screen.

const INITIAL: EmailAgainState = { seq: 0, result: null };

export function EmailAgain({ applicationId, emailed }: { applicationId: string; emailed: boolean }) {
  const t = useTranslations("AdminApplication.emailAgain");
  const [state, formAction, pending] = useActionState(emailAgainAction, INITIAL);
  const answerRef = useRef<HTMLParagraphElement>(null);
  const result = state.result;
  // The new answer takes focus: the button that had it may be gone after the refresh.
  useEffect(() => {
    if (state.seq > 0) answerRef.current?.focus();
  }, [state.seq]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  const answer =
    result?.kind === "sent" ? (
      <p ref={answerRef} tabIndex={-1} role="status" className="text-[13px] font-semibold text-night">
        {t("done")}
      </p>
    ) : result ? (
      <p ref={answerRef} tabIndex={-1} role="alert" className="text-[13px] font-semibold text-error">
        {t(result.kind === "not-found" ? "notFound" : "failed")}
      </p>
    ) : null;

  if (emailed) return answer;
  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col items-start gap-2 rounded-[14px] border-2 border-error px-3.5 py-3 text-[13px]">
      <input type="hidden" name="applicationId" value={applicationId} />
      <p className="font-semibold text-error">{t("notSent")}</p>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-11 items-center justify-center rounded-full border border-night bg-surface px-5 font-heading text-sm font-semibold text-night hover:bg-field disabled:cursor-wait disabled:opacity-60"
      >
        {pending ? t("sending") : t("button")}
      </button>
      {answer}
    </form>
  );
}
