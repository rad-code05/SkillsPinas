"use client";

import { useClerk, useSession, useSignIn } from "@clerk/nextjs";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getPathname } from "@/i18n/navigation";
import { afterPassword } from "./after-password";
import { BACKUP_CODE, EMAIL, SIX_DIGITS, errorOnStep, normalizeBackupCode, signInError, type SignInError, type SignInErrorKey, type SignInStep } from "./sign-in-errors";

// Admin sign-in, as drawn on the canvas (Join, admin variant):
// - returning (AdminLogin, story 1.4): email + password → authenticator code (or a
//   backup code instead, each works once) → console;
// - first time (AdminFirstLogin, story 1.3): email + password → emailed code (Clerk
//   Device Trust, new device) → authenticator setup (Clerk "setup-mfa" session task)
//   → backup codes → console.
// Which one only shows after the password; the hero starts with the returning
// steps, the everyday case.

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

export function AdminSignIn({
  notAllowed,
  expired,
  returnPath,
  checkAdminAccount,
  afterSignIn,
}: {
  notAllowed: boolean;
  /** The admin's session ended (or was ended): "Please sign in again". */
  expired: boolean;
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

  const submitTotp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!SIX_DIGITS.test(code)) return setError("codeFormat");
    void run(async () => {
      const { error: verifyError } = await signIn.mfa.verifyTOTP({ code });
      if (verifyError) return fail(verifyError);
      if (signIn.status === "complete") return finishSignIn();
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

  return (
    <div className="grid w-full grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-16">
      <section className="flex flex-col gap-4 lg:pt-6">
        <p className="font-heading text-xs font-medium uppercase tracking-[.28em] text-mist">{t("kicker")}</p>
        <h1 className="font-heading text-[2rem] font-bold leading-[1.02] tracking-[-0.03em] sm:text-6xl">
          <span className="text-mist/80">{t("titleStart")}</span> {t("titleEnd")}
          <span className="text-coral">.</span>
        </h1>
        <p className="hidden max-w-xl text-lg text-white md:block">{t("intro")}</p>
        <ol aria-label={t("stepsLabel")} className="hidden max-w-xl border-t border-white/25 md:block">
          {flow.map((id, index) => {
            const done = index < current;
            const now = index === current;
            return (
              <li
                key={id}
                aria-current={now ? "step" : undefined}
                className={`flex items-center gap-4 border-b border-white/25 py-3 font-heading text-base ${now ? "font-semibold text-white" : done ? "font-medium text-white" : "font-medium text-mist"}`}
              >
                <span
                  aria-hidden="true"
                  className={`flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-sm ${done ? "border-coral bg-coral text-night" : now ? "border-white" : "border-mist/60"}`}
                >
                  {done ? <CheckIcon /> : index + 1}
                </span>
                {t(`steps.${id}`)}
              </li>
            );
          })}
        </ol>
        <p className="flex max-w-xl items-start gap-2.5 text-sm text-mist">
          <ShieldIcon />
          {t("rule")}
        </p>
      </section>

      <section aria-labelledby="sign-in-title" className="flex flex-col gap-5 rounded-[20px] bg-surface p-6 text-ink shadow-[0_24px_60px_rgba(11,43,54,.35)] sm:p-8">
        <p className="font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted">
          {t("stepOf", { current: current + 1, total: flow.length })}
        </p>
        <div className="flex flex-col gap-2">
          <h2 id="sign-in-title" ref={titleRef} tabIndex={-1} className="outline-none font-heading text-[1.75rem] font-semibold leading-tight tracking-[-0.02em] text-balance sm:text-[2rem]">
            {title}
            <span className="text-coral">.</span>
          </h2>
          <p className="text-muted">{t(`${screen}.lead`)}</p>
          {/* Part of the lead (small gap): keeps Continue on the first screen of mid-size phones. */}
          {/* Only once Clerk has loaded and found no session: a live session whose
              short-lived token ran out (background tab) also arrives here, and
              Clerk then refreshes it and goes on to the page. */}
          {expired && clerk.loaded && !session && step === "signin" && !error ? (
            <p role="status" className="mt-1 flex items-start gap-1.5 text-[13px] font-semibold text-muted">
              <InfoIcon />
              {t("expired")}
            </p>
          ) : null}
        </div>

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
                aria-describedby={error ? "sign-in-error" : undefined}
                className={inputClass(error === "emailFormat" || error === "wrongCredentials")}
              />
            </Field>
            <Field label={t("signin.password")}>
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={error === "passwordRequired" || error === "wrongCredentials"}
                aria-describedby={error ? "sign-in-error" : undefined}
                className={inputClass(error === "passwordRequired" || error === "wrongCredentials")}
              />
            </Field>
            <Note>{t("signin.note")}</Note>
            <ErrorText error={error} detail={errorDetail} />
            <Submit busy={busy || leaving}>{t("signin.submit")}</Submit>
          </form>
        ) : screen === "backupCode" ? (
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
                aria-describedby={error ? "sign-in-error" : undefined}
                className={`h-14 w-full min-w-0 rounded-xl border bg-field px-3.5 font-mono text-xl font-semibold tracking-[.06em] text-ink ${error ? "border-2 border-error" : "border-field-border"}`}
              />
            </Field>
            <button type="button" onClick={() => switchCodeMode(false)} disabled={busy || leaving} className={linkButton}>
              {t("backupCode.useTotp")}
            </button>
            <Note>{t("backupCode.note")}</Note>
            <ErrorText error={error} detail={errorDetail} />
            <div className="flex flex-wrap items-center gap-2.5">
              <Submit busy={busy || leaving} className="flex-1">
                {t("backupCode.submit")}
              </Submit>
              <button type="button" onClick={startOver} disabled={busy || leaving} className={secondaryButton}>
                {t("back")}
              </button>
            </div>
          </form>
        ) : step === "totp" ? (
          <form onSubmit={submitTotp} noValidate className="flex flex-col gap-4">
            <CodeField label={t("totp.label")} value={code} onChange={setCode} invalid={!!error} />
            <button type="button" onClick={() => switchCodeMode(true)} disabled={busy || leaving} className={linkButton}>
              {t("totp.useBackup")}
            </button>
            <Note>{t("totp.note")}</Note>
            <ErrorText error={error} detail={errorDetail} />
            <div className="flex flex-wrap items-center gap-2.5">
              <Submit busy={busy || leaving} className="flex-1">
                {t("totp.submit")}
              </Submit>
              <button type="button" onClick={startOver} disabled={busy || leaving} className={secondaryButton}>
                {t("back")}
              </button>
            </div>
          </form>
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
                aria-describedby={error ? "sign-in-error" : undefined}
                className="size-5 shrink-0 accent-night"
              />
              {t("backup.confirm")}
            </label>
            <ErrorText error={error} detail={errorDetail} />
            <Submit busy={busy || leaving}>{t("backup.submit")}</Submit>
          </form>
        )}
      </section>
    </div>
  );
}

function groupsOfFour(secret: string) {
  return secret.match(/.{1,4}/g) ?? [];
}

const inputClass = (invalid: boolean) =>
  `h-12 rounded-xl border bg-field px-3.5 text-base text-ink ${invalid ? "border-2 border-error" : "border-field-border"}`;

const secondaryButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-night bg-white px-4 font-heading text-[13px] font-semibold text-night hover:bg-field disabled:opacity-60";

const linkButton =
  "min-h-11 self-start text-left text-[13px] font-semibold text-night underline hover:text-coral-dark disabled:opacity-60";

const smallButton =
  "inline-flex min-h-11 items-center rounded-full border border-night bg-white px-3.5 font-heading text-xs font-semibold text-night hover:bg-field";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
      {label}
      {children}
    </label>
  );
}

function CodeField({ label, value, onChange, invalid }: { label: string; value: string; onChange: (v: string) => void; invalid: boolean }) {
  return (
    <Field label={label}>
      <input
        name="code"
        inputMode="numeric"
        placeholder="••••••"
        autoComplete="one-time-code"
        maxLength={6}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        aria-invalid={invalid}
        aria-describedby={invalid ? "sign-in-error" : undefined}
        className={`h-14 w-full min-w-0 rounded-xl border bg-field px-3.5 font-heading text-[26px] font-semibold tracking-[.4em] text-ink ${invalid ? "border-2 border-error" : "border-field-border"}`}
      />
    </Field>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2.5 rounded-xl bg-field px-3 py-2.5 text-sm text-muted">
      <InfoIcon />
      {children}
    </p>
  );
}

function ErrorText({ error, detail }: { error: SignInErrorKey | null; detail: SignInError }) {
  const t = useTranslations("AdminLogin.errors");
  const format = useFormatter();
  // Only shown after a failed attempt in the browser, so the browser's own time
  // zone is safe here (no server-rendered copy to disagree with).
  const lockedUntil = detail.key === "locked" && detail.lockedUntil ? new Date(detail.lockedUntil) : null;
  const time = lockedUntil
    ? format.dateTime(lockedUntil, {
        hour: "numeric",
        minute: "2-digit",
        // A lockout that ends on another day says which day.
        ...(lockedUntil.toDateString() === new Date().toDateString() ? {} : { weekday: "short", month: "short", day: "numeric" }),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
    : "";
  const seconds = detail.key === "rateLimited" ? (detail.waitSeconds ?? 0) : 0;
  return (
    <p id="sign-in-error" role="alert" className="empty:hidden flex items-start gap-1.5 text-[13px] font-semibold text-error">
      {error ? (
        <>
          <AlertIcon />
          {t(error, { time, seconds })}
        </>
      ) : null}
    </p>
  );
}

function Submit({ busy, children, className = "" }: { busy: boolean; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="submit"
      disabled={busy}
      aria-busy={busy}
      className={`h-[52px] min-w-40 shrink-0 rounded-full bg-coral px-6 font-heading text-[15px] font-semibold text-night hover:brightness-95 disabled:opacity-60 ${className}`}
    >
      {children}
    </button>
  );
}

// One stroke icon set (CLAUDE.md): 24px grid, currentColor, decorative.
function Icon({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`mt-px shrink-0 ${className}`}>
      {children}
    </svg>
  );
}
const CheckIcon = () => <Icon className="mt-0 size-4"><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>;
const ShieldIcon = () => <Icon><path d="M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6z" /><path d="M9 12l2 2 4-4" /></Icon>;
const InfoIcon = () => <Icon className="text-night"><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5v.01" /></Icon>;
const AlertIcon = () => <Icon><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.01" /></Icon>;
const PhoneIcon = () => <Icon className="text-night"><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M11 18.5h2" /></Icon>;
const CopyIcon = () => <Icon className="mt-0 size-4"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></Icon>;
const DownloadIcon = () => <Icon className="mt-0 size-4"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></Icon>;
