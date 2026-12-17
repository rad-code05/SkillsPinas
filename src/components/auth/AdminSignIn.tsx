"use client";

import { useClerk, useSession, useSignIn } from "@clerk/nextjs";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, getPathname } from "@/i18n/navigation";
import { afterPassword } from "./after-password";
import { afterSetup } from "./after-setup";
import { RECOVER_TAB_PARAM } from "./recover-tab";
import { SecondFactorForm } from "./SecondFactorForm";
import { EMAIL, SIX_DIGITS, errorOnStep, signInError, type SignInError, type SignInErrorKey, type SignInStep } from "./sign-in-errors";
import {
  CodeField,
  CopyIcon,
  DownloadIcon,
  ErrorText,
  Field,
  Note,
  Notice,
  PhoneIcon,
  SignInFrame,
  Submit,
  inputClass,
  secondaryButton,
  smallButton,
  useSignInIds,
} from "./sign-in-ui";

// Admin sign-in, as drawn on the canvas (Join, admin variant):
// - returning (AdminLogin, story 1.4): email + password → authenticator code (or a
//   backup code instead, each works once) → console;
// - first time (AdminFirstLogin, story 1.3): email + password → emailed code (Clerk
//   Device Trust, new device) → authenticator setup (Clerk "setup-mfa" session task)
//   → backup codes → console.
// Which one only shows after the password; the hero starts with the returning
// steps, the everyday case. "Forgot?" opens the password reset (AdminRecover).

type Step = SignInStep;
const FLOWS = {
  returning: ["signin", "totp", "done"],
  first: ["signin", "email", "setup", "backup", "done"],
} as const satisfies Record<string, readonly (Step | "done")[]>;

type Totp = { uri: string; secret: string };

// Set (to the Clerk user id) when the authenticator is accepted, cleared when the
// admin confirms the backup codes. Clerk ends the setup task at that same moment,
// so without it a reload, a language switch or the back button on the backup step
// would skip to the console and the codes (shown only once) would be lost. Holds
// no codes: after a remount, a new set replaces the old one.
const BACKUP_PENDING = "skillspinas.admin.backupPending";

export type RecoverHref = { pathname: "/admin/recover"; query: Record<string, string> };

export function AdminSignIn({
  notAllowed,
  expired,
  passwordChanged,
  authenticatorSetUp,
  recoverHref,
  returnPath,
  checkAdminAccount,
  afterSignIn,
}: {
  notAllowed: boolean;
  /** The admin's session ended (or was ended): "Please sign in again". */
  expired: boolean;
  /** Sent here by the password reset to finish signing in with the new password. */
  passwordChanged: boolean;
  /** Sent back here after turning on 2-step on a trusted device: log in with the new authenticator. */
  authenticatorSetUp: boolean;
  /** "Forgot?": the password reset, keeping the page to return to. */
  recoverHref: RecoverHref;
  /** Where to go once signed in: the admin page asked for (checked on the server) or the console. */
  returnPath: string;
  /** Server action: may the signed-in (pending) account be an admin? Refuses and ends it if not. */
  checkAdminAccount: () => Promise<boolean>;
  /** Server action: remember this browser had a session (for "Please sign in again"). */
  afterSignIn: () => Promise<void>;
}) {
  const t = useTranslations("AdminLogin");
  const locale = useLocale();
  const router = useRouter();
  const clerk = useClerk();
  const { signIn } = useSignIn();
  const { session } = useSession();

  // A session that still has to set up 2-step always shows the setup step (also
  // after a reload, or when Clerk finishes the sign-in into that task itself);
  // only the backup codes, shown after setup but before the task ends, come later.
  const [movedTo, setMovedTo] = useState<Step | null>(null);
  const pendingSetup = session?.currentTask?.key === "setup-mfa";
  const step: Step = movedTo === "backup" ? "backup" : pendingSetup ? "setup" : (movedTo ?? "signin");
  const flow: readonly (Step | "done")[] = step === "signin" || step === "totp" ? FLOWS.returning : FLOWS.first;
  // The code step has two modes: authenticator code, or a backup code instead.
  const [useBackup, setUseBackup] = useState(false);
  const screen = step === "totp" && useBackup ? "backupCode" : step;

  const [error, setError] = useState<SignInErrorKey | null>(notAllowed ? "notAllowed" : null);
  // Read by the reset below, which must keep the server's "not-allowed" message
  // (React Strict Mode in dev, and a hidden page shown again, run that reset).
  const notAllowedRef = useRef(notAllowed);
  useLayoutEffect(() => {
    notAllowedRef.current = notAllowed;
  }, [notAllowed]);
  // What the error's text needs (lockout end, seconds to wait); read only for those keys.
  const [errorDetail, setErrorDetail] = useState<SignInError>({ key: "generic" });
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [resent, setResent] = useState(false);
  const [totp, setTotp] = useState<Totp | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState<"key" | "codes" | "file" | null>(null);
  const [totpAttempt, setTotpAttempt] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const totpRequested = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const ids = useSignInIds();

  // Clerk sends the browser to "/" after signing out unless told where to go:
  // stay on this page, with the "can't open the admin console" message if refused.
  function signOutHere(refused = false) {
    const href = refused ? { pathname: "/admin/login", query: { reason: "not-allowed" } } : "/admin/login";
    return clerk.signOut({ redirectUrl: getPathname({ href, locale }) });
  }

  // The refusal can also arrive while this page stays mounted (only the query
  // changes, e.g. after signOutHere(true)): show it then too.
  const [seenNotAllowed, setSeenNotAllowed] = useState(notAllowed);
  if (seenNotAllowed !== notAllowed) {
    setSeenNotAllowed(notAllowed);
    if (notAllowed) setError("notAllowed");
    else if (error === "notAllowed") setError(null);
  }

  function goToConsole(decorateUrl?: (url: string) => string) {
    // The page renders on the server: keep the button busy until it arrives.
    setLeaving(true);
    const url = decorateUrl ? decorateUrl(returnPath) : returnPath;
    // A failure only loses the "Please sign in again" message later: go on anyway.
    void afterSignIn()
      .catch(() => undefined)
      .then(() => {
        if (url.startsWith("http")) window.location.href = url;
        else router.push(url);
      });
  }

  // Arriving already fully signed in (e.g. the back button): go on to the page. A
  // session the server just refused ("not-allowed") is signed out instead.
  // Checked once, when Clerk first loads: mid-flow, Clerk ends the setup task as
  // soon as the authenticator code is accepted (re-rendering before our own state
  // moves on), and the admin must still see their backup codes.
  const arrivalChecked = useRef(false);
  useEffect(() => {
    if (!clerk.loaded || arrivalChecked.current) return;
    arrivalChecked.current = true;
    if (!session) return;
    if (notAllowed) void signOutHere(true);
    else if (!session.currentTask && sessionStorage.getItem(BACKUP_PENDING) === session.user.id) {
      void replaceBackupCodes();
    } else if (!session.currentTask) {
      // Still signed in (e.g. a stale token sent here): the login's request may
      // have cleared the marker, so remember the session again, then go on.
      void afterSignIn()
        .catch(() => undefined)
        .then(() => router.replace(returnPath));
    }
    // router and returnPath are stable for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clerk.loaded, session, notAllowed]);

  // With Cache Components, Next keeps a page it navigates away from alive but hidden
  // (React <Activity>), state included. A sign-in must start fresh when the admin
  // comes back (e.g. after signing out of the console), so reset when hidden.
  useLayoutEffect(
    () => () => {
      // Shown again later: don't move focus to the title then, only on a new step.
      firstRender.current = true;
      arrivalChecked.current = false;
      totpRequested.current = false;
      setMovedTo(null);
      setUseBackup(false);
      setError(notAllowedRef.current ? "notAllowed" : null);
      setBusy(false);
      setLeaving(false);
      setEmail("");
      setPassword("");
      setCode("");
      setResent(false);
      setTotp(null);
      setBackupCodes([]);
      setSaved(false);
      setCopied(null);
    },
    [],
  );

  // Entering the setup step: first make sure this account may be an admin at all
  // (a non-admin must not add an authenticator here; the server ends its session),
  // then ask Clerk for a new authenticator secret, once.
  useEffect(() => {
    if (step !== "setup" || !session?.user || totpRequested.current) return;
    totpRequested.current = true;
    const user = session.user;
    checkAdminAccount()
      .then(async (allowed) => {
        if (!allowed) {
          totpRequested.current = false;
          moveTo("signin");
          setError("notAllowed");
          return signOutHere(true);
        }
        const created = await user.createTOTP();
        setTotp({ uri: created.uri ?? "", secret: created.secret ?? "" });
      })
      .catch((err: unknown) => {
        totpRequested.current = false;
        void fail(err);
      });
    // clerk and moveTo/fail are stable for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, session, totpAttempt]);

  // A new step: empty code box (the setup step can follow the email step without
  // moveTo(), when Clerk finishes the sign-in into its setup task), and focus on its
  // title so screen readers announce it (also when the code step changes mode).
  // Not on the first render.
  const [shownStep, setShownStep] = useState(step);
  if (shownStep !== step) {
    setShownStep(step);
    setCode("");
  }
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    titleRef.current?.focus();
  }, [screen]);

  // Leaving the backup step before confirming: the browser asks first.
  useEffect(() => {
    if (step !== "backup") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [step]);

  // A new set of backup codes (replaces the old set) for the backup step.
  async function replaceBackupCodes() {
    const user = session?.user;
    try {
      if (!user) throw new Error("no session");
      const created = await user.createBackupCode();
      setError(null);
      setBackupCodes(created.codes);
    } catch (err) {
      await fail(err);
    }
    setMovedTo("backup");
  }

  function moveTo(next: Step) {
    setError(null);
    setCode("");
    setUseBackup(false);
    setMovedTo(next);
  }

  function switchCodeMode(backup: boolean) {
    setError(null);
    setCode("");
    setUseBackup(backup);
  }

  /**
   * Shows the message for a Clerk error on the current step; a dead sign-in attempt
   * (expired, or locked mid-code) starts again from the password (errorOnStep).
   * `wrongCodeAs` names the step's own "wrong code".
   */
  async function fail(err: unknown, wrongCodeAs?: SignInErrorKey) {
    const found = signInError(err);
    const { key, restart } = errorOnStep(found.key, step);
    if (restart) {
      await signIn.reset();
      setResent(false);
      moveTo("signin");
    }
    setErrorDetail(found);
    setError(key === "wrongCode" && wrongCodeAs ? wrongCodeAs : key);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      await fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function finishSignIn() {
    const { error: finalizeError } = await signIn.finalize({
      navigate: ({ session: finished, decorateUrl }) => {
        if (finished?.currentTask?.key === "setup-mfa") return moveTo("setup");
        if (finished?.currentTask) return setError("generic");
        // Clerk calls this again when the setup task ends (authenticator code
        // accepted). The backup codes come first; finishSetup() goes on from there.
        if (totpRequested.current) return;
        goToConsole(decorateUrl);
      },
    });
    if (finalizeError) await fail(finalizeError);
  }

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL.test(email.trim())) return setError("emailFormat");
    if (!password) return setError("passwordRequired");
    void run(async () => {
      const { error: passwordError } = await signIn.password({ emailAddress: email.trim(), password });
      if (passwordError) return fail(passwordError);
      setPassword("");
      // A new sign-in: drop an old "?reason=not-allowed", or a reload during setup
      // would read it and sign this (allowed) admin out.
      if (notAllowed) router.replace(getPathname({ href: "/admin/login", locale }));
      switch (afterPassword(signIn.status, signIn.supportedSecondFactors)) {
        case "email": {
          const { error: sendError } = await signIn.mfa.sendEmailCode();
          if (sendError) return fail(sendError);
          return moveTo("email");
        }
        case "finish":
          return finishSignIn();
        case "totp":
          return moveTo("totp");
        case "notAllowed":
          // Leave no half-finished sign-in attempt behind.
          await signIn.reset();
          return setError("notAllowed");
        case "generic":
          return setError("generic");
      }
    });
  };

  const submitEmailCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!SIX_DIGITS.test(code)) return setError("codeFormat");
    void run(async () => {
      const { error: verifyError } = await signIn.mfa.verifyEmailCode({ code });
      if (verifyError) return fail(verifyError);
      if (signIn.status === "complete") return finishSignIn();
      setError("generic");
    });
  };

  const resendEmailCode = () =>
    run(async () => {
      const { error: sendError } = await signIn.mfa.sendEmailCode();
      if (sendError) return fail(sendError);
      setResent(true);
    });

  const startOver = () =>
    run(async () => {
      await signIn.reset();
      setResent(false);
      moveTo("signin");
    });

  const submitAuthenticatorCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!SIX_DIGITS.test(code)) return setError("codeFormat");
    const user = session?.user;
    if (!user) return setError("generic");
    void run(async () => {
      const verified = await user.verifyTOTP({ code });
      // Clerk returns backup codes only here, once (if the account has none yet).
      const codes = verified.backupCodes ?? [];
      if (codes.length === 0) return finishSetup();
      sessionStorage.setItem(BACKUP_PENDING, user.id);
      setBackupCodes(codes);
      moveTo("backup");
    });
  };

  async function finishSetup() {
    // No verified second factor yet (set up on a device Clerk already trusts, e.g.
    // after another admin removed the authenticator): the console would refuse
    // this session, so log in once more with a code from the new authenticator.
    const fresh = await session?.reload();
    if (afterSetup(fresh?.factorVerificationAge) === "signInAgain") {
      setLeaving(true);
      await clerk.signOut({
        redirectUrl: getPathname({ href: { pathname: "/admin/login", query: { ...recoverHref.query, reason: "authenticator-set-up" } }, locale }),
      });
      // Only the query changes, so this page stays mounted: start the sign-in again.
      totpRequested.current = false;
      setTotp(null);
      setBackupCodes([]);
      setSaved(false);
      setLeaving(false);
      return moveTo("signin");
    }
    // Usually Clerk has already ended the "setup-mfa" task when the code was
    // accepted (and after a reload there is none): then there is nothing to wait for.
    if (!session?.currentTask) return goToConsole();
    // Otherwise re-activating the session ends it.
    await clerk.setActive({
      session: session?.id,
      navigate: ({ decorateUrl }) => goToConsole(decorateUrl),
    });
  }

  const submitBackup = (e: React.FormEvent) => {
    e.preventDefault();
    if (backupCodes.length === 0) return;
    if (!saved) return setError("mustConfirm");
    sessionStorage.removeItem(BACKUP_PENDING);
    void run(finishSetup);
  };

  // Signed in with the wrong account (or stuck): sign out and start again.
  const switchAccount = () =>
    run(async () => {
      await signOutHere();
      totpRequested.current = false;
      setTotp(null);
      moveTo("signin");
    });

  async function copy(text: string, what: "key" | "codes") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      setError("copyFailed");
    }
  }

  function downloadCodes() {
    const text = `${t("backup.fileHeader")}\n\n${backupCodes.join("\n")}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "skillspinas-backup-codes.txt";
    link.click();
    // Later, not at once: some browsers would cancel the download.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setCopied("file");
  }

  const current = flow.indexOf(step);
  const title = t(`${screen}.title`);
  // Only once Clerk has loaded and found no session: a live session whose
  // short-lived token ran out (background tab) also arrives here, and Clerk then
  // refreshes it and goes on to the page.
  const showExpired = expired && clerk.loaded && !session && step === "signin" && !error;
  const showPasswordChanged = passwordChanged && clerk.loaded && (step === "signin" || step === "setup") && !error;
  const showAuthenticatorSetUp = authenticatorSetUp && clerk.loaded && !session && step === "signin" && !error;

  return (
    <SignInFrame
      ids={ids}
      kicker={t("kicker")}
      titleStart={t("titleStart")}
      titleEnd={t("titleEnd")}
      intro={t("intro")}
      stepsLabel={t("stepsLabel")}
      steps={flow.map((id) => ({ id, label: t(`steps.${id}`) }))}
      current={current}
      rule={t("rule")}
      stepOf={t("stepOf", { current: current + 1, total: flow.length })}
      title={title}
      titleRef={titleRef}
      lead={t(`${screen}.lead`)}
      notice={showExpired ? <Notice>{t("expired")}</Notice> : showPasswordChanged ? <Notice>{t("passwordChanged")}</Notice> : showAuthenticatorSetUp ? <Notice>{t("authenticatorSetUp")}</Notice> : null}
    >
        {!clerk.loaded ? (
          <p className="text-muted" role="status">
            {t("loading")}
          </p>
        ) : step === "signin" ? (
          <form onSubmit={submitPassword} noValidate className="flex flex-col gap-4">
            <Field label={t("signin.email")}>
              <input
                type="email"
                name="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={error === "emailFormat" || error === "wrongCredentials"}
                aria-describedby={error ? ids.error : undefined}
                className={inputClass(error === "emailFormat" || error === "wrongCredentials")}
              />
            </Field>
            {/* "Forgot?" sits beside the label but after the field in the page, so the
                keyboard goes from the password straight on, not through the link. */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 [grid-template-areas:'label_link'_'field_field']">
              <label htmlFor="admin-password" className="[grid-area:label] text-[13px] font-semibold">
                {t("signin.password")}
              </label>
              <input
                id="admin-password"
                type="password"
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={error === "passwordRequired" || error === "wrongCredentials" || error === "passwordLeaked"}
                aria-describedby={error ? ids.error : undefined}
                className={`[grid-area:field] ${inputClass(error === "passwordRequired" || error === "wrongCredentials" || error === "passwordLeaked")}`}
              />
              <Link href={recoverHref} className="[grid-area:link] -my-3 inline-flex min-h-11 items-center text-[13px] font-semibold text-night underline hover:text-coral-dark">
                {t("signin.forgot")}
              </Link>
            </div>
            <Note>{t("signin.note")}</Note>
            <ErrorText error={error} detail={errorDetail} />
            <Submit busy={busy || leaving}>{t("signin.submit")}</Submit>
          </form>
        ) : step === "totp" ? (
          <SecondFactorForm
            useBackup={useBackup}
            onSwitchMode={switchCodeMode}
            busy={busy || leaving}
            error={error}
            errorDetail={errorDetail}
            setError={setError}
            run={run}
            fail={fail}
            onComplete={finishSignIn}
            onBack={startOver}
            lostHref={{ ...recoverHref, query: { ...recoverHref.query, [RECOVER_TAB_PARAM]: "authenticator" } }}
          />
        ) : step === "email" ? (
          <form onSubmit={submitEmailCode} noValidate className="flex flex-col gap-4">
            <CodeField label={t("email.label", { email: email.trim() })} value={code} onChange={setCode} invalid={!!error} />
            <p className="text-sm text-muted">
              <button type="button" onClick={resendEmailCode} disabled={busy} className="min-h-11 font-semibold text-night underline hover:text-coral-dark">
                {resent ? t("email.resent") : t("email.resend")}
              </button>
            </p>
            <ErrorText error={error} detail={errorDetail} />
            <div className="flex flex-wrap items-center gap-2.5">
              <Submit busy={busy || leaving} className="flex-1">
                {t("email.submit")}
              </Submit>
              <button type="button" onClick={startOver} disabled={busy || leaving} className={secondaryButton}>
                {t("back")}
              </button>
            </div>
          </form>
        ) : step === "setup" ? (
          <form onSubmit={submitAuthenticatorCode} noValidate className="flex flex-col gap-4">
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
                    <button type="button" onClick={() => copy(totp.secret, "key")} className={smallButton}>
                      {copied === "key" ? t("setup.copied") : t("setup.copyKey")}
                    </button>
                  </div>
                </div>
              </div>
            ) : error ? (
              <button type="button" onClick={() => setTotpAttempt((n) => n + 1)} className={secondaryButton}>
                {t("setup.retry")}
              </button>
            ) : (
              <p className="text-muted" role="status">
                {t("setup.preparing")}
              </p>
            )}
            <p className="flex items-start gap-2.5 text-sm text-muted">
              <PhoneIcon />
              {t("setup.adminOnly")}
            </p>
            <CodeField label={t("setup.label")} value={code} onChange={setCode} invalid={!!error} />
            <ErrorText error={error} detail={errorDetail} />
            <Submit busy={busy || leaving || !totp}>{t("setup.submit")}</Submit>
            <p className="text-sm text-muted">
              <button type="button" onClick={switchAccount} disabled={busy} className="min-h-11 font-semibold text-night underline hover:text-coral-dark">
                {t("setup.otherAccount")}
              </button>
            </p>
          </form>
        ) : (
          <form onSubmit={submitBackup} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 rounded-[14px] border border-border p-4">
              <p className="font-heading text-[11px] font-medium uppercase tracking-[.24em]">{t("backup.heading")}</p>
              {/* Monospace: Clerk's codes mix l, 1, 0 and o. */}
              <ol className="grid grid-cols-2 gap-x-3 gap-y-2 font-mono text-base font-semibold tracking-[.06em] whitespace-nowrap">
                {backupCodes.map((backupCode) => (
                  <li key={backupCode}>{backupCode}</li>
                ))}
              </ol>
              {backupCodes.length === 0 ? (
                <button type="button" onClick={() => run(replaceBackupCodes)} disabled={busy} className={secondaryButton}>
                  {t("setup.retry")}
                </button>
              ) : null}
              <div className={`flex flex-wrap gap-2 ${backupCodes.length === 0 ? "hidden" : ""}`}>
                <button type="button" onClick={() => copy(backupCodes.join("\n"), "codes")} className={secondaryButton}>
                  <CopyIcon />
                  {copied === "codes" ? t("backup.copied") : t("backup.copy")}
                </button>
                <button type="button" onClick={downloadCodes} className={secondaryButton}>
                  <DownloadIcon />
                  {copied === "file" ? t("backup.downloaded") : t("backup.download")}
                </button>
              </div>
            </div>
            <Note>{t("backup.note")}</Note>
            <label className="flex min-h-11 items-center gap-2.5 py-1 text-sm font-semibold">
              <input
                type="checkbox"
                checked={saved}
                onChange={(e) => setSaved(e.target.checked)}
                aria-invalid={error === "mustConfirm"}
                aria-describedby={error ? ids.error : undefined}
                className="size-5 shrink-0 accent-night"
              />
              {t("backup.confirm")}
            </label>
            <ErrorText error={error} detail={errorDetail} />
            <Submit busy={busy || leaving}>{t("backup.submit")}</Submit>
          </form>
        )}
    </SignInFrame>
  );
}

function groupsOfFour(secret: string) {
  return secret.match(/.{1,4}/g) ?? [];
}
