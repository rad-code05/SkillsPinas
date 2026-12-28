"use client";

import { useTranslations } from "next-intl";
import { Fragment, startTransition, useActionState, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { inviteRowAction, type RowActionResult, type RowActionState } from "@/app/[locale]/admin/(console)/invites/actions";
import { LOCALE_NAMES } from "@/i18n/routing";
import type { InviteStatus } from "@/server/admin/invites";
import { TestChip } from "./TestChip";

// Canvas AdminInvites (phase=2), "Sent invites": a table on wider screens, cards up
// to 720 px (the table's fixed columns leave too little for names below that), both from the same rows with only one shown. Resend and Revoke
// open the canvas's inline confirmation inside the row (agreed 2026-12-17): focus
// moves to its question, Escape or Cancel closes it and puts focus back on the
// button, and after the answer focus goes to the message above the list. Both views
// render the panel, so focus always goes to the copy that is visible.

export type SentInviteRow = {
  id: string;
  fullName: string;
  email: string;
  barangay: string;
  city: string;
  /** An invite to an invented place: the "Test" chip (slice 2.3.0). */
  isTest: boolean;
  status: InviteStatus;
  canResend: boolean;
  canRevoke: boolean;
  /** Formatted on the server (Asia/Manila); null shows a dash. */
  sent: string | null;
  expires: string | null;
};

type Action = "resend" | "revoke";
type Asking = { id: string; action: Action } | null;

const INITIAL: RowActionState = { seq: 0, answer: null };

const PILL: Record<InviteStatus, string> = {
  not_sent: "border-sun-light-bg bg-[#FFF1D6] text-night",
  sent: "border-night bg-surface text-night",
  used: "border-field bg-field text-muted",
  expired: "border-field-border bg-field text-muted",
  revoked: "border-error bg-surface text-error line-through",
};

const SMALL_BTN = "inline-flex h-9 max-[720px]:h-11 items-center rounded-full border bg-surface px-3 font-heading text-xs font-semibold";
const HEAD = "border-b border-border px-2 py-2.5 text-left text-xs font-semibold text-muted first:pl-4 last:pr-4";
const CELL = "border-t border-[#E9EEEF] px-2 py-2.5 align-middle first:pl-4 last:pr-4";

export function SentInvites({ rows, caption }: { rows: SentInviteRow[]; caption: string }) {
  const t = useTranslations("AdminInvites");
  const [state, formAction, pending] = useActionState(inviteRowAction, INITIAL);
  const [asking, setAsking] = useState<Asking>(null);
  // What to focus after the next render: the open question, a row's button, or the message.
  const [focusNext, setFocusNext] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  // A new answer: close the panel and move focus to the message (React's "adjust
  // state while rendering" pattern, once per answer).
  const [handledSeq, setHandledSeq] = useState(0);
  if (state.seq !== handledSeq) {
    setHandledSeq(state.seq);
    setAsking(null);
    setFocusNext("message");
  }

  useLayoutEffect(() => {
    if (!focusNext || !root.current) return;
    const visible = [...root.current.querySelectorAll<HTMLElement>(`[data-focus="${focusNext}"]`)].find(
      (el) => el.getClientRects().length > 0,
    );
    visible?.focus();
    setFocusNext(null);
  }, [focusNext]);

  function open(id: string, action: Action) {
    setAsking({ id, action });
    setFocusNext("question");
  }
  function cancel() {
    if (!asking) return;
    setFocusNext(`${asking.action}:${asking.id}`);
    setAsking(null);
  }
  function confirm() {
    if (!asking) return;
    const data = new FormData();
    data.set("intent", asking.action);
    data.set("inviteId", asking.id);
    startTransition(() => formAction(data));
  }

  const message = state.answer ? answerMessage(t, state.answer) : null;

  const actions = (r: SentInviteRow) => (
    <span className="flex flex-wrap gap-1.5">
      {r.canResend && (
        <button
          type="button"
          data-focus={`resend:${r.id}`}
          aria-label={t("resendLabel", { name: r.fullName })}
          aria-expanded={asking?.id === r.id && asking.action === "resend"}
          disabled={pending}
          onClick={() => open(r.id, "resend")}
          className={`${SMALL_BTN} border-night text-night hover:bg-field`}
        >
          {t("resend")}
        </button>
      )}
      {r.canRevoke && (
        <button
          type="button"
          data-focus={`revoke:${r.id}`}
          aria-label={t("revokeLabel", { name: r.fullName })}
          aria-expanded={asking?.id === r.id && asking.action === "revoke"}
          disabled={pending}
          onClick={() => open(r.id, "revoke")}
          className={`${SMALL_BTN} border-error text-error hover:bg-[#FDECEA]`}
        >
          {t("revoke")}
        </button>
      )}
    </span>
  );

  const panel = (r: SentInviteRow) => {
    if (asking?.id !== r.id) return null;
    const revoke = asking.action === "revoke";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending) {
        e.preventDefault();
        cancel();
      }
    };
    return (
      // The question gets focus when the panel opens, so it is read once; no group label repeating it.
      <div onKeyDown={onKeyDown}
        className="flex flex-wrap items-center gap-2 rounded-xl bg-field px-3 py-2.5 text-[13px]">
        <p data-focus="question" tabIndex={-1} className="outline-none min-w-0 flex-[1_1_260px] [overflow-wrap:anywhere]">
          {t(revoke ? "askRevoke" : "askResend", { name: r.fullName })}
        </p>
        <button
          type="button"
          onClick={confirm}
          disabled={pending}
          className={`inline-flex h-11 items-center rounded-full px-3.5 font-heading text-xs font-semibold disabled:opacity-70 ${
            revoke ? "bg-error text-white" : "bg-coral text-night hover:bg-[#ff8f73]"
          }`}
        >
          {pending ? t(revoke ? "revoking" : "sending") : t(revoke ? "confirmRevoke" : "confirmResend")}
        </button>
        <button type="button" onClick={cancel} disabled={pending} className={`${SMALL_BTN} h-11 border-night px-3.5 text-night hover:bg-surface`}>
          {t("cancel")}
        </button>
      </div>
    );
  };

  const pill = (s: InviteStatus) => (
    <span className={`inline-flex h-6 items-center whitespace-nowrap rounded-full border px-2.5 text-[11px] font-bold ${PILL[s]}`}>
      {t(`status.${s}`)}
    </span>
  );
  const date = (value: string | null) =>
    value ?? (
      <>
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t("none")}</span>
      </>
    );

  return (
    <div ref={root} className="flex flex-col gap-3">
      {/* Always in the page, so screen readers announce it when it fills; focus lands here after an answer. */}
      <div role="status" data-focus="message" tabIndex={-1} className={`outline-none ${message ? "" : "sr-only"}`}>
        {message && (
          <p
            className={`rounded-xl border px-3 py-2.5 text-[13px] [overflow-wrap:anywhere] ${
              message.ok ? "border-night bg-field" : "border-2 border-error bg-surface font-semibold text-error"
            }`}
          >
            {message.text}
          </p>
        )}
      </div>

      <div className="overflow-hidden rounded-[20px] border border-border bg-surface max-[720px]:hidden">
        <table className="w-full table-fixed border-separate border-spacing-0 text-[13px]">
          <caption className="sr-only">{caption}</caption>
          <colgroup>
            <col className="w-[30%]" />
            <col className="w-[22%]" />
            <col className="w-[76px]" />
            <col className="w-[92px]" />
            <col className="w-[116px]" />
            <col className="w-[184px]" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className={HEAD}>{t("colWho")}</th>
              <th scope="col" className={HEAD}>{t("colBarangay")}</th>
              <th scope="col" className={HEAD}>{t("colSent")}</th>
              <th scope="col" className={HEAD}>{t("colExpires")}</th>
              <th scope="col" className={HEAD}>{t("colStatus")}</th>
              <th scope="col" className={HEAD}>{t("colActions")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Fragment key={r.id}>
                <tr>
                  <th scope="row" className={`${CELL} text-left font-normal`}>
                    <strong className="block font-semibold [overflow-wrap:anywhere]">{r.fullName}</strong>
                    <span className="text-xs text-muted [overflow-wrap:anywhere]">{r.email}</span>
                  </th>
                  <td className={CELL}>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="[overflow-wrap:anywhere]">{r.barangay}</span>
                      {r.isTest && <TestChip label={t("testLabel")} />}
                    </span>
                    <span className="text-xs text-muted [overflow-wrap:anywhere]">{r.city}</span>
                  </td>
                  <td className={CELL}>{date(r.sent)}</td>
                  <td className={CELL}>{date(r.expires)}</td>
                  <td className={CELL}>{pill(r.status)}</td>
                  <td className={CELL}>{actions(r)}</td>
                </tr>
                {asking?.id === r.id && (
                  <tr>
                    <td colSpan={6} className="px-4 pb-2.5">
                      {panel(r)}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <ul aria-label={caption} className="flex flex-col gap-2 min-[720px]:hidden">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-[13px]">
            <span className="min-w-0">
              <strong className="block font-heading text-[15px] font-semibold [overflow-wrap:anywhere]">{r.fullName}</strong>
              <span className="text-xs text-muted [overflow-wrap:anywhere]">{r.email}</span>
            </span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="[overflow-wrap:anywhere]">
                {r.barangay}, {r.city}
              </span>
              {r.isTest && <TestChip label={t("testLabel")} />}
            </span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
              {pill(r.status)}
              <span>
                {t("colSent")}: {date(r.sent)}
              </span>
              <span>
                {t("colExpires")}: {date(r.expires)}
              </span>
            </span>
            {(r.canResend || r.canRevoke) && actions(r)}
            {panel(r)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function answerMessage(
  t: ReturnType<typeof useTranslations<"AdminInvites">>,
  answer: RowActionResult,
): { ok: boolean; text: string } {
  if (answer.action === "resend") {
    const r = answer.result;
    switch (r.kind) {
      case "sent":
        return { ok: true, text: t("resent", { email: r.email, language: LOCALE_NAMES[r.language].name }) };
      case "not-sent":
        return { ok: false, text: t("resendNotSent", { email: r.email }) };
      case "not-resendable":
        return { ok: false, text: t("notResendable") };
      case "has-captain":
        return { ok: false, text: t("resendHasCaptain") };
      case "open-invite":
        return { ok: false, text: t("resendOpenInvite") };
      case "open-application":
        return { ok: false, text: t("resendOpenApplication") };
      case "rate-limited":
        return { ok: false, text: t("error.rateLimited") };
      case "invalid":
      case "failed":
        return { ok: false, text: t("actionFailed") };
    }
  }
  if (answer.action === "revoke") {
    const r = answer.result;
    switch (r.kind) {
      case "revoked":
        return { ok: true, text: t("revoked") };
      case "not-revocable":
        return { ok: false, text: t("notRevocable") };
      case "invalid":
      case "failed":
        return { ok: false, text: t("actionFailed") };
    }
  }
  return { ok: false, text: t("actionFailed") };
}
