"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { PROOF_ACCEPT, PROOF_KINDS, precheckProofFile, REQUIRED_PROOF_KINDS, type ProofKind, type ProofType } from "@/lib/proof-files";
import type { FinishResult, StartResult } from "@/server/join/documents";
import { AlertIcon, CheckIcon, linkButton } from "./sign-in-ui";
import { putFile } from "./upload-file";

// The join's documents step (canvas Join, "Show you're the captain"): one row per
// kind with its Upload button. Each file goes from the browser straight to the
// private bucket (signed URL), then the server checks its bytes and records it.
// The attestation and "Send for checking" come in slice 2.2.3.

type ErrorKey = "tooBig" | "heic" | "wrongType" | "empty" | "notReal" | "failed" | "stalled" | "notOpen" | "rateLimited";
type Row =
  | { state: "idle" }
  | { state: "uploading"; percent: number }
  | { state: "checking" }
  | { state: "done"; type: ProofType; size: number }
  | { state: "error"; error: ErrorKey; file: File | null };

const TYPE_LABEL: Record<ProofType, string> = { "image/jpeg": "JPG", "image/png": "PNG", "application/pdf": "PDF" };
const PRECHECK_ERROR = { "too-big": "tooBig", heic: "heic", "wrong-type": "wrongType", empty: "empty" } as const satisfies Record<string, ErrorKey>;
// Worth trying the same file again (the network), as opposed to choosing another.
const RETRYABLE: ReadonlySet<ErrorKey> = new Set(["failed", "stalled", "rateLimited"]);
const START_ERROR = { invalid: "failed", "not-open": "notOpen", "rate-limited": "rateLimited", failed: "failed" } as const satisfies Record<
  Exclude<StartResult["kind"], "ready">,
  ErrorKey
>;

export function JoinDocuments({
  startUpload,
  finishUpload,
  onSignOut,
  signingOut,
  onBusyChange,
}: {
  startUpload: (input: { kind: ProofKind; type: ProofType; size: number }) => Promise<StartResult>;
  finishUpload: (input: { kind: ProofKind; path: string }) => Promise<FinishResult>;
  onSignOut: () => void;
  signingOut: boolean;
  /** Told whenever an upload starts or ends (the page warns before leaving mid-upload). */
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useTranslations("JoinCaptain.documents");
  const format = useFormatter();
  const baseId = useId();
  const [rows, setRows] = useState<Record<ProofKind, Row>>({ id: { state: "idle" }, oath: { state: "idle" }, proclamation: { state: "idle" } });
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
    set(kind, { state: "error", error, file });
    announce(t("announce.error", { doc: t(`kinds.${kind}.title`), message: t(`errors.${error}`) }));
  };

  async function upload(kind: ProofKind, file: File) {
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
    fail(kind, finish.kind === "not-real" ? "notReal" : finish.kind === "not-open" ? "notOpen" : "failed", finish.kind === "not-real" ? null : file);
  }

  const busy = PROOF_KINDS.some((kind) => rows[kind].state === "uploading" || rows[kind].state === "checking");
  useEffect(() => onBusyChange?.(busy), [busy, onBusyChange]);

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
          return (
            <li key={kind} className="flex flex-col gap-2 border-b border-border py-3">
              <div className="flex items-center gap-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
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
                  <span id={statusId} className={`text-xs text-pretty ${row.state === "done" ? "text-ink" : "text-muted"}`}>
                    {row.state === "done"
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
                    row.state === "done" ? "bg-night text-white" : "bg-surface text-night hover:bg-field"
                  } ${working || signingOut ? "pointer-events-none opacity-60" : ""}`}
                >
                  {row.state === "done" ? <CheckIcon /> : null}
                  {row.state === "done" ? t("uploaded") : t("upload")}
                  <span className="sr-only">
                    {" "}
                    {row.state === "done" ? t("replaceFor", { doc: t(`kinds.${kind}.title`) }) : t(`kinds.${kind}.title`)}
                  </span>
                  <input
                    id={inputId}
                    type="file"
                    accept={PROOF_ACCEPT}
                    disabled={working || signingOut}
                    aria-describedby={row.state === "error" ? `${statusId} ${errorId}` : statusId}
                    aria-invalid={row.state === "error" ? true : undefined}
                    className="sr-only"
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
                    <button type="button" className={linkButton} disabled={busy || signingOut} onClick={() => row.file && void upload(kind, row.file)}>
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
      <p className="text-xs text-muted">{t("fileRules")}</p>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <div className="flex flex-col items-start gap-1">
        <button type="button" onClick={onSignOut} disabled={busy || signingOut} className={linkButton}>
          {t("signOut")}
        </button>
        <p className="text-[13px] text-muted">{t("signOutNote")}</p>
      </div>
    </div>
  );
}
