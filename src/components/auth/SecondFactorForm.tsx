"use client";

import { useSignIn } from "@clerk/nextjs";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useContext, useState } from "react";
import { BACKUP_CODE, SIX_DIGITS, normalizeBackupCode, type SignInError, type SignInErrorKey } from "./sign-in-errors";
import { CodeField, ErrorText, Field, KeepTogether, Note, SignInIdsContext, SignInTextsContext, Submit, linkButton, secondaryButton } from "./sign-in-ui";

/**
 * The 2-step code of a sign-in that has passed its password (status
 * "needs_second_factor"): an authenticator code, or a backup code instead (each
 * works once). Shared by the admin sign-in and the admin password reset, which
 * both end here. The page around it owns the busy state and the error line, and
 * shows the title and lead for `useBackup`.
 */
export function SecondFactorForm({
  useBackup,
  onSwitchMode,
  busy,
  error,
  errorDetail,
  setError,
  run,
  fail,
  onComplete,
  onBack,
  lostHref,
}: {
  useBackup: boolean;
  onSwitchMode: (backup: boolean) => void;
  busy: boolean;
  error: SignInErrorKey | null;
  errorDetail: SignInError;
  setError: (key: SignInErrorKey) => void;
  /** Runs an action with the page busy; a thrown error goes to `fail`. */
  run: (action: () => Promise<void>) => Promise<void>;
  /** Shows a Clerk error; `wrongCodeAs` names this step's own "wrong code". */
  fail: (err: unknown, wrongCodeAs?: SignInErrorKey) => Promise<void>;
  /** The sign-in is complete: finalize it. */
  onComplete: () => Promise<void>;
  /** A Back button (the sign-in starts over); none on the reset (the password is already changed). */
  onBack?: () => void;
  /** "Lost your authenticator?" links here (the login); plain text on the reset, which is that page. */
  lostHref?: { pathname: "/admin/recover"; query: Record<string, string> };
}) {
  // Same keys in both groups (SignInTexts).
  const t = useTranslations(useContext(SignInTextsContext) as "AdminLogin");
  const ids = useContext(SignInIdsContext);
  const { signIn } = useSignIn();
  const [code, setCode] = useState("");
  // A new mode starts with an empty box.
  const [shownMode, setShownMode] = useState(useBackup);
  if (shownMode !== useBackup) {
    setShownMode(useBackup);
    setCode("");
  }

  const submitTotp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!SIX_DIGITS.test(code)) return setError("codeFormat");
    void run(async () => {
      const { error: verifyError } = await signIn.mfa.verifyTOTP({ code });
      if (verifyError) return fail(verifyError);
      if (signIn.status === "complete") return onComplete();
      setError("generic");
    });
  };

  const submitBackupCode = (e: React.FormEvent) => {
    e.preventDefault();
    const backupCode = normalizeBackupCode(code);
    if (!backupCode) return setError("backupCodeFormat");
    if (!BACKUP_CODE.test(backupCode)) return setError("wrongBackupCode");
    void run(async () => {
      const { error: verifyError } = await signIn.mfa.verifyBackupCode({ code: backupCode });
      if (verifyError) return fail(verifyError, "wrongBackupCode");
      if (signIn.status === "complete") return onComplete();
      setError("generic");
    });
  };

  const back = onBack ? (
    <button type="button" onClick={onBack} disabled={busy} className={secondaryButton}>
      {t("back")}
    </button>
  ) : null;

  return useBackup ? (
    <form onSubmit={submitBackupCode} noValidate className="flex flex-col gap-4">
      <Field label={t("backupCode.label")}>
        <input
          name="backup-code"
          autoComplete="one-time-code"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={40}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? ids.error : undefined}
          className={`h-14 w-full min-w-0 rounded-xl border bg-field px-3.5 font-mono text-xl font-semibold tracking-[.06em] text-ink ${error ? "border-2 border-error" : "border-field-border"}`}
        />
      </Field>
      <button type="button" onClick={() => onSwitchMode(false)} disabled={busy} className={linkButton}>
        {t("backupCode.useTotp")}
      </button>
      <Note>{t("backupCode.note")}</Note>
      <ErrorText error={error} detail={errorDetail} />
      <div className="flex flex-wrap items-center gap-2.5">
        <Submit busy={busy} className="flex-1">
          {t("backupCode.submit")}
        </Submit>
        {back}
      </div>
    </form>
  ) : (
    <form onSubmit={submitTotp} noValidate className="flex flex-col gap-4">
      <CodeField label={t("totp.label")} value={code} onChange={setCode} invalid={!!error} />
      <button type="button" onClick={() => onSwitchMode(true)} disabled={busy} className={linkButton}>
        {t("totp.useBackup")}
      </button>
      <Note>
        <KeepTogether>
          {t.rich("totp.note", {
            lost: (chunks) =>
              lostHref ? (
                <Link href={lostHref} className="font-semibold text-night underline hover:text-coral-dark">
                  <KeepTogether>{chunks}</KeepTogether>
                </Link>
              ) : (
                <KeepTogether>{chunks}</KeepTogether>
              ),
          })}
        </KeepTogether>
      </Note>
      <ErrorText error={error} detail={errorDetail} />
      <div className="flex flex-wrap items-center gap-2.5">
        <Submit busy={busy} className="flex-1">
          {t("totp.submit")}
        </Submit>
        {back}
      </div>
    </form>
  );
}
