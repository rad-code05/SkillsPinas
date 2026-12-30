"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { PROOF_ACCEPT, PROOF_KINDS, precheckProofFile, REQUIRED_PROOF_KINDS, type ProofKind, type ProofType } from "@/lib/proof-files";
import type { DocumentState } from "@/server/join/application";
import type { FinishResult, StartResult } from "@/server/join/documents";
import type { SendResult } from "@/server/join/send-for-checking";
import { AlertIcon, CheckIcon, KeepTogether, linkButton, Submit } from "./sign-in-ui";
import { putFile } from "./upload-file";

// The join's documents step (canvas Join, "Show you're the captain"): one row per
// kind with its Upload button. Each file goes from the browser straight to the
// private bucket (signed URL), then the server checks its bytes and records it.
// Then the attestation tick and "Send for checking" (slice 2.2.3). A captain who
// comes back later starts with each document's state (uploaded, expired: upload
// again, or missing; application.ts). A returned application (slice 2.3.3, canvas
// CaptainStatus "Returned") uses the same rows on My application: the documents the
// admin named need a new file, the others stay as sent unless replaced.

type ErrorKey = "tooBig" | "heic" | "wrongType" | "empty" | "notReal" | "failed" | "stalled" | "notOpen" | "signedOut" | "rateLimited";
type SendError = "idMissing" | "notAttested" | "filesExpired" | "notReplaced" | "busy" | "notOpen" | "failed";
type Row =
  | { state: "idle" }
  | { state: "expired" }
  /** Returned: the file the admin already has (kept unless replaced). */
  | { state: "sent"; type: ProofType; size: number }
  | { state: "uploading"; percent: number }
  | { state: "checking" }
  | { state: "done"; type: ProofType; size: number }
  | { state: "error"; error: ErrorKey; file: File | null };

const TYPE_LABEL: Record<ProofType, string> = { "image/jpeg": "JPG", "image/png": "PNG", "application/pdf": "PDF" };
const PRECHECK_ERROR = { "too-big": "tooBig", heic: "heic", "wrong-type": "wrongType", empty: "empty" } as const satisfies Record<string, ErrorKey>;
// Worth trying the same file again (the network), as opposed to choosing another.
const RETRYABLE: ReadonlySet<ErrorKey> = new Set(["failed", "stalled", "rateLimited"]);
const START_ERROR = { invalid: "failed", "not-open": "notOpen", "signed-out": "signedOut", "rate-limited": "rateLimited", failed: "failed" } as const satisfies Record<
  Exclude<StartResult["kind"], "ready">,
  ErrorKey
>;

/** A row's first state from what the server knows (a captain coming back later). */
function initialRow(doc: DocumentState | undefined): Row {
  if (doc?.state === "uploaded") return { state: "done", type: doc.type, size: doc.size };
  if (doc?.state === "expired") return { state: "expired" };
  if (doc?.state === "sent") return { state: "sent", type: doc.type, size: doc.size };
  return { state: "idle" };
}

export function JoinDocuments({
  barangay,
  initial,
  startUpload,
  finishUpload,
  sendApplication,
  onSent,
  signInHref,
  onSignOut,
  signingOut = false,
  onBusyChange,
  named,
}: {
  /** The invite's barangay, for the attestation ("… captain of {barangay}"; no "Brgy.", decision 2026-12-17). */
  barangay: string;
  /** Each document's state when the captain comes back later; none on a first visit. */
  initial?: readonly DocumentState[];
  startUpload: (input: { kind: ProofKind; type: ProofType; size: number }) => Promise<StartResult>;
  finishUpload: (input: { kind: ProofKind; path: string }) => Promise<FinishResult>;
  /** "Send for checking" (server action). */
  sendApplication: (input: { attested: boolean }) => Promise<SendResult>;
  /** The application went to the admins. */
  onSent: (sentAt: string) => void;
  /** The general sign-in, for a captain whose session ended meanwhile. */
  signInHref: string;
  /** "Sign out for now" (the join); none on My application, whose bar has its own. */
  onSignOut?: () => void;
  signingOut?: boolean;
  /** Told whenever an upload or the send starts or ends (the page warns before leaving mid-upload). */
  onBusyChange?: (busy: boolean) => void;
  /** A returned application: the documents the admin named, each needing a new file. */
  named?: readonly ProofKind[];
}) {
  const t = useTranslations("JoinCaptain.documents");
  const format = useFormatter();
  const baseId = useId();
  const [rows, setRows] = useState<Record<ProofKind, Row>>(() => {
    const find = (kind: ProofKind) => initial?.find((doc) => doc.kind === kind);
    return { id: initialRow(find("id")), oath: initialRow(find("oath")), proclamation: initialRow(find("proclamation")) };
  });
  const [attested, setAttested] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<{ key: SendError; docs?: string } | null>(null);
  // The session ended (another tab, or it expired): nothing more can be uploaded or sent.
  const [signedOut, setSignedOut] = useState(false);
  const sendErrorId = `${baseId}-send-error`;
  // One polite message for screen readers: start, done or the error of the last change.
  const [announcement, setAnnouncement] = useState("");
  const lastPercent = useRef<Partial<Record<ProofKind, number>>>({});
  const announceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Emptied first, so the same message twice (the same error again) is still read out.
  const announce = (message: string) => {
    clearTimeout(announceTimer.current);
    setAnnouncement("");
    announceTimer.current = setTimeout(() => setAnnouncement(message), 50);
  };
  useEffect(() => () => clearTimeout(announceTimer.current), []);

  const set = (kind: ProofKind, row: Row) => setRows((current) => ({ ...current, [kind]: row }));
  const fail = (kind: ProofKind, error: ErrorKey, file: File | null) => {
    if (error === "signedOut") setSignedOut(true);
    set(kind, { state: "error", error, file });
    announce(t("announce.error", { doc: t(`kinds.${kind}.title`), message: t(`errors.${error}`) }));
  };

  async function upload(kind: ProofKind, file: File) {
    setSendError(null);
    const checked = precheckProofFile(file);
    if (!checked.ok) return fail(kind, PRECHECK_ERROR[checked.reason], null);

    set(kind, { state: "uploading", percent: 0 });
    lastPercent.current[kind] = 0;
    announce(t("announce.uploading", { doc: t(`kinds.${kind}.title`) }));
    let start: StartResult;
    try {
      start = await startUpload({ kind, type: checked.type, size: file.size });
    } catch {
      return fail(kind, "failed", file);
    }
    if (start.kind !== "ready") return fail(kind, START_ERROR[start.kind], file);

    const sent = await putFile(start.uploadUrl, file, checked.type, (percent) => {
      set(kind, { state: "uploading", percent });
      // Every 25 %: often enough to follow, not so often a screen reader talks over itself.
      if (percent - (lastPercent.current[kind] ?? 0) >= 25 && percent < 100) {
        lastPercent.current[kind] = percent;
        announce(t("announce.progress", { doc: t(`kinds.${kind}.title`), percent }));
      }
    });
    if (sent === "too-big") return fail(kind, "tooBig", null);
    if (sent === "wrong-type") return fail(kind, "wrongType", null);
    if (sent !== "ok") return fail(kind, sent, file);

    set(kind, { state: "checking" });
    let finish: FinishResult;
    try {
      finish = await finishUpload({ kind, path: start.path });
    } catch {
      return fail(kind, "failed", file);
    }
    if (finish.kind === "recorded") {
      set(kind, { state: "done", type: finish.type, size: file.size });
      announce(t("announce.done", { doc: t(`kinds.${kind}.title`) }));
      return;
    }
    const error = finish.kind === "not-real" ? "notReal" : finish.kind === "not-open" ? "notOpen" : finish.kind === "signed-out" ? "signedOut" : "failed";
    fail(kind, error, finish.kind === "not-real" ? null : file);
  }

  const returned = named !== undefined;
  const docList = (kinds: readonly ProofKind[]) => format.list(kinds.map((kind) => t(`kinds.${kind}.title`)), { type: "conjunction" });
  const uploading = PROOF_KINDS.some((kind) => rows[kind].state === "uploading" || rows[kind].state === "checking");
  const busy = uploading || sending;
  useEffect(() => onBusyChange?.(busy), [busy, onBusyChange]);

  const sendFailed = (key: SendError, docs?: string) => {
    setSendError({ key, docs });
    // Read out even when the same message comes twice (the alert line may not change).
    announce(t(`sendErrors.${key}`, { docs: docs ?? "" }));
  };

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending || signingOut) return;
    // Checked here first, like the canvas: the database checks both again.
    if (uploading) return sendFailed("busy");
    if (rows.id.state !== "done" && rows.id.state !== "sent") return sendFailed("idMissing");
    const notReplaced = (named ?? []).filter((kind) => rows[kind].state !== "done");
    if (notReplaced.length > 0) return sendFailed("notReplaced", docList(notReplaced));
    if (!attested) return sendFailed("notAttested");
    setSendError(null);
    setSending(true);
    let result: SendResult;
    try {
      result = await sendApplication({ attested: true });
    } catch {
      result = { kind: "failed" };
    }
    setSending(false);
    switch (result.kind) {
      case "sent":
        return onSent(result.sentAt);
      case "files-expired": {
        // Those files are too old to send (or already gone): ask for them again.
        setRows((current) => {
          const next = { ...current };
          for (const kind of result.kinds) next[kind] = { state: "expired" };
          return next;
        });
        return sendFailed("filesExpired", docList(result.kinds));
      }
      case "not-replaced":
        // The database knows of no new file for these (another tab, or an upload lost).
        setRows((current) => {
          const next = { ...current };
          for (const kind of result.kinds) if (next[kind].state === "done") next[kind] = { state: "idle" };
          return next;
        });
        return sendFailed("notReplaced", docList(result.kinds));
      case "id-missing":
        setRows((current) => ({ ...current, id: current.id.state === "done" ? { state: "expired" } : current.id }));
        return sendFailed("idMissing");
      case "not-attested":
        setAttested(false);
        return sendFailed("notAttested");
      case "signed-out":
        setSignedOut(true);
        setSendError(null);
        return announce(t("signedOut.announce"));
      case "not-open":
        return sendFailed("notOpen");
      default:
        return sendFailed("failed");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col border-t border-border">
        {PROOF_KINDS.map((kind) => {
          const row = rows[kind];
          const required = REQUIRED_PROOF_KINDS.includes(kind);
          const inputId = `${baseId}-${kind}`;
          const statusId = `${inputId}-status`;
          const errorId = `${inputId}-error`;
          const working = row.state === "uploading" || row.state === "checking";
          // Returned: a named document still waiting for its new file.
          const wanted = named?.includes(kind) === true && (row.state === "sent" || row.state === "idle");
          return (
            <li key={kind} className="flex flex-col gap-2 border-b border-border py-3">
              {/* Returned: the longer "Upload new file" (tl, ceb) drops under the text on a
                  narrow phone rather than squeezing it (canvas CaptainStatus rows wrap). */}
              <div className={returned ? "flex flex-wrap items-center gap-x-3 gap-y-2" : "flex items-center gap-3"}>
                <div className={`flex min-w-0 flex-col gap-0.5 ${returned ? "flex-[1_1_200px]" : "flex-1"}`}>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <strong className="text-sm text-ink">{t(`kinds.${kind}.title`)}</strong>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-heading text-[10px] font-semibold uppercase tracking-[.12em] ${
                        required ? "border-night bg-night text-white" : "border-field-border bg-surface text-muted"
                      }`}
                    >
                      {required ? t("required") : t("optional")}
                    </span>
                  </span>
                  <span
                    id={statusId}
                    className={`text-xs text-pretty ${row.state === "done" || row.state === "sent" ? "text-ink" : row.state === "expired" ? "font-semibold text-error" : "text-muted"} ${wanted ? "font-semibold !text-error" : ""}`}
                  >
                    {wanted
                      ? t("named")
                      : row.state === "expired"
                      ? <KeepTogether>{t("expired")}</KeepTogether>
                      : row.state === "sent"
                      ? t("sentFile", { type: TYPE_LABEL[row.type], size: format.number(Math.max(0.1, row.size / 1_000_000), { maximumFractionDigits: 1, minimumFractionDigits: 1 }) })
                      : row.state === "done"
                      ? t("done", { type: TYPE_LABEL[row.type], size: format.number(Math.max(0.1, row.size / 1_000_000), { maximumFractionDigits: 1, minimumFractionDigits: 1 }) })
                      : row.state === "uploading"
                        ? t("progress", { percent: row.percent })
                        : row.state === "checking"
                          ? t("checking")
                          : t(`kinds.${kind}.hint`)}
                  </span>
                </div>
                {/* A real file input inside its label: its name is "Upload Government ID",
                    keyboard and screen readers reach it, and the label looks like the canvas's pill. */}
                <label
                  htmlFor={inputId}
                  className={`inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-night px-4 font-heading text-xs font-semibold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-night ${
                    row.state === "done" || wanted ? "bg-night text-white" : "bg-surface text-night hover:bg-field"
                  } ${working || sending || signingOut || signedOut ? "pointer-events-none opacity-60" : ""}`}
                >
                  {row.state === "done" ? <CheckIcon /> : null}
                  {row.state === "done" ? t("uploaded") : returned ? t("uploadNew") : t("upload")}
                  <span className="sr-only">
                    {" "}
                    {row.state === "done" ? t("replaceFor", { doc: t(`kinds.${kind}.title`) }) : t(`kinds.${kind}.title`)}
                  </span>
                  <input
                    id={inputId}
                    type="file"
                    accept={PROOF_ACCEPT}
                    disabled={working || sending || signingOut || signedOut}
                    aria-describedby={row.state === "error" ? `${statusId} ${errorId}` : statusId}
                    aria-invalid={row.state === "error" ? true : undefined}
                    className="sr-only"
                    // It looks like a button, so Enter opens the picker too: Chromium opens a
                    // file input on Space only (found by the keyboard-only e2e, slice 2.2.5).
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      // Always prevented, so the browser's own Enter action never adds a
                      // second picker; a held key (repeat) opens nothing more.
                      event.preventDefault();
                      if (!event.repeat) event.currentTarget.click();
                    }}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      // Cleared so choosing the same file again still fires a change.
                      event.target.value = "";
                      if (file) void upload(kind, file);
                    }}
                  />
                </label>
              </div>
              {row.state === "uploading" ? (
                <progress
                  max={100}
                  value={row.percent}
                  aria-label={t("progressLabel", { doc: t(`kinds.${kind}.title`) })}
                  className="h-1.5 w-full overflow-hidden rounded-full bg-border [&::-moz-progress-bar]:bg-night [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:bg-night"
                />
              ) : null}
              {row.state === "error" ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p id={errorId} className="flex items-start gap-1.5 text-[13px] font-semibold text-error">
                    <AlertIcon />
                    {t(`errors.${row.error}`)}
                  </p>
                  {RETRYABLE.has(row.error) && row.file ? (
                    <button type="button" className={linkButton} disabled={busy || signingOut || signedOut} onClick={() => row.file && void upload(kind, row.file)}>
                      {t("retry")}
                      <span className="sr-only"> {t(`kinds.${kind}.title`)}</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted">{returned ? t("fileRulesReturned") : t("fileRules")}</p>
      {signedOut ? (
        <p role="alert" className="flex items-start gap-1.5 rounded-xl border border-error bg-surface px-3 py-2.5 text-[13px] font-semibold text-error">
          <AlertIcon />
          <span>
            {t.rich("signedOut.text", {
              signin: (chunks) => (
                <a href={signInHref} className="text-night underline hover:text-coral-dark">
                  {chunks}
                </a>
              ),
            })}
          </span>
        </p>
      ) : (
        <form method="post" onSubmit={send} noValidate className="flex flex-col gap-4">
          {/* The whole line is the label: a big tap target (44 px or more). */}
          <label className="flex min-h-11 items-start gap-2.5 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              checked={attested}
              onChange={(event) => {
                setAttested(event.target.checked);
                if (sendError?.key === "notAttested") setSendError(null);
              }}
              disabled={sending || signingOut}
              aria-invalid={sendError?.key === "notAttested" ? true : undefined}
              aria-describedby={sendError ? sendErrorId : undefined}
              className="mt-0.5 size-5 shrink-0 accent-night"
            />
            <KeepTogether>{t("attest", { barangay })}</KeepTogether>
          </label>
          {sendError ? (
            <p id={sendErrorId} role="alert" className="flex items-start gap-1.5 text-[13px] font-semibold text-error">
              <AlertIcon />
              <KeepTogether>{t(`sendErrors.${sendError.key}`, { docs: sendError.docs ?? "" })}</KeepTogether>
            </p>
          ) : null}
          <Submit busy={sending}>{sending ? t("sending") : returned ? t("sendAgain") : t("send")}</Submit>
        </form>
      )}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {onSignOut ? (
        <div className="flex flex-col items-start gap-1">
          <button type="button" onClick={onSignOut} disabled={busy || signingOut} className={linkButton}>
            {t("signOut")}
          </button>
          <p className="text-[13px] text-muted">{t("signOutNote")}</p>
        </div>
      ) : null}
    </div>
  );
}
