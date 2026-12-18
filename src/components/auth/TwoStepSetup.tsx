"use client";

import { useTranslations } from "next-intl";
import { QRCodeSVG } from "qrcode.react";
import { Fragment, useId, useState } from "react";
import type { SignInError, SignInErrorKey } from "./sign-in-errors";
import { CodeField, CopyIcon, DownloadIcon, ErrorText, Note, PhoneIcon, Submit, secondaryButton, smallButton } from "./sign-in-ui";

// The two steps every account with 2-step goes through once (story 1.3, reused by
// the captain join in 2.2): add the authenticator app, then save the backup codes.
// Each flow keeps its own title, lead, "authenticator only" note and file header;
// the rest of the wording is shared (messages "TwoStepSetup").

export type Totp = { uri: string; secret: string };

export function AuthenticatorSetupForm({
  totp,
  code,
  onCodeChange,
  onSubmit,
  onRetry,
  onlyNote,
  error,
  errorDetail,
  onCopyFailed,
  busy,
  otherAccount,
}: {
  /** Null while Clerk prepares the key (or after it failed: then "Try again"). */
  totp: Totp | null;
  code: string;
  onCodeChange: (code: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onRetry: () => void;
  /** "Admins/Captains use an authenticator app only…" */
  onlyNote: string;
  error: SignInErrorKey | null;
  errorDetail: SignInError;
  onCopyFailed: () => void;
  busy: boolean;
  /** "Not you? Sign out…", where the flow offers it. */
  otherAccount?: { label: string; onClick: () => void };
}) {
  const t = useTranslations("TwoStepSetup");
  const [copied, setCopied] = useState(false);

  async function copyKey(secret: string) {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      onCopyFailed();
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {totp ? (
        <div className="flex flex-wrap items-center gap-4 rounded-[14px] border border-border bg-field p-4">
          <div className="rounded-lg border-2 border-night bg-white p-1.5">
            <QRCodeSVG value={totp.uri} size={112} title={t("setup.qrLabel")} level="M" />
          </div>
          <div className="flex min-w-44 flex-1 flex-col gap-2 text-sm text-muted">
            <p>
              <strong className="block text-ink">{t("setup.scan")}</strong>
              {t("setup.scanMore")}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="max-w-full rounded-lg border border-field-border bg-white px-2.5 py-1.5 font-sans text-[15px] font-semibold tracking-[.08em] text-ink">
                {/* Spaces between the groups (outside the no-wrap spans), so lines break only there. */}
                {groupsOfFour(totp.secret).map((group, index) => (
                  <Fragment key={index}>
                    {index > 0 ? " " : null}
                    <span className="whitespace-nowrap">{group}</span>
                  </Fragment>
                ))}
              </code>
              <button type="button" onClick={() => copyKey(totp.secret)} className={smallButton}>
                {copied ? t("setup.copied") : t("setup.copyKey")}
              </button>
            </div>
          </div>
        </div>
      ) : error ? (
        <button type="button" onClick={onRetry} className={secondaryButton}>
          {t("setup.retry")}
        </button>
      ) : (
        <p className="text-muted" role="status">
          {t("setup.preparing")}
        </p>
      )}
      <p className="flex items-start gap-2.5 text-sm text-muted">
        <PhoneIcon />
        {onlyNote}
      </p>
      <CodeField label={t("setup.label")} value={code} onChange={onCodeChange} invalid={!!error} />
      <ErrorText error={error} detail={errorDetail} />
      <Submit busy={busy || !totp}>{t("setup.submit")}</Submit>
      {otherAccount ? (
        <p className="text-sm text-muted">
          <button type="button" onClick={otherAccount.onClick} disabled={busy} className="min-h-11 font-semibold text-night underline hover:text-coral-dark">
            {otherAccount.label}
          </button>
        </p>
      ) : null}
    </form>
  );
}

export function BackupCodesForm({
  codes,
  saved,
  onSavedChange,
  onSubmit,
  onRetry,
  fileHeader,
  error,
  errorDetail,
  errorId,
  onCopyFailed,
  busy,
}: {
  /** Shown once; empty after a failure (then "Try again" makes a new set). */
  codes: string[];
  saved: boolean;
  onSavedChange: (saved: boolean) => void;
  onSubmit: (e: React.FormEvent) => void;
  onRetry: () => void;
  /** First line of the downloaded file: whose codes these are. */
  fileHeader: string;
  error: SignInErrorKey | null;
  errorDetail: SignInError;
  errorId: string;
  onCopyFailed: () => void;
  busy: boolean;
}) {
  const t = useTranslations("TwoStepSetup");
  const codesHeadingId = useId();
  const [done, setDone] = useState<"codes" | "file" | null>(null);

  async function copyCodes() {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setDone("codes");
    } catch {
      onCopyFailed();
    }
  }

  function downloadCodes() {
    const text = `${fileHeader}\n\n${codes.join("\n")}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "skillspinas-backup-codes.txt";
    link.click();
    // Later, not at once: some browsers would cancel the download.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setDone("file");
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-[14px] border border-border p-4">
        <p id={codesHeadingId} className="font-heading text-[11px] font-medium uppercase tracking-[.24em]">
          {t("backup.heading")}
        </p>
        {/* Monospace: Clerk's codes mix l, 1, 0 and o. */}
        <ol aria-labelledby={codesHeadingId} className="grid grid-cols-2 gap-x-3 gap-y-2 font-mono text-base font-semibold tracking-[.06em] whitespace-nowrap">
          {codes.map((backupCode) => (
            <li key={backupCode}>{backupCode}</li>
          ))}
        </ol>
        {codes.length === 0 ? (
          <button type="button" onClick={onRetry} disabled={busy} className={secondaryButton}>
            {t("setup.retry")}
          </button>
        ) : null}
        <div className={`flex flex-wrap gap-2 ${codes.length === 0 ? "hidden" : ""}`}>
          <button type="button" onClick={copyCodes} className={secondaryButton}>
            <CopyIcon />
            {done === "codes" ? t("backup.copied") : t("backup.copy")}
          </button>
          <button type="button" onClick={downloadCodes} className={secondaryButton}>
            <DownloadIcon />
            {done === "file" ? t("backup.downloaded") : t("backup.download")}
          </button>
        </div>
      </div>
      <Note>{t("backup.note")}</Note>
      <label className="flex min-h-11 items-center gap-2.5 py-1 text-sm font-semibold">
        <input
          type="checkbox"
          checked={saved}
          onChange={(e) => onSavedChange(e.target.checked)}
          aria-invalid={error === "mustConfirm"}
          aria-describedby={error ? errorId : undefined}
          className="size-5 shrink-0 accent-night aria-invalid:outline-2 aria-invalid:outline-offset-2 aria-invalid:outline-error"
        />
        {t("backup.confirm")}
      </label>
      <ErrorText error={error} detail={errorDetail} />
      <Submit busy={busy}>{t("backup.submit")}</Submit>
    </form>
  );
}

function groupsOfFour(secret: string) {
  return secret.match(/.{1,4}/g) ?? [];
}
