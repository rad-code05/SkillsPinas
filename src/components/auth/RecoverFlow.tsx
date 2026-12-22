"use client";

import { useClerk, useSession, useSignIn } from "@clerk/nextjs";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, getPathname } from "@/i18n/navigation";
import { PASSWORD_MIN_LENGTH, passwordLongEnough, passwordTooLong } from "@/lib/password-policy";
import { afterPassword } from "./after-password";
import { SecondFactorForm } from "./SecondFactorForm";
import { EMAIL, SIX_DIGITS, errorOnStep, signInError, type SignInError, type SignInErrorKey } from "./sign-in-errors";
import { afterSecondFactorEnded, recoverStart } from "./recover-start";
import { LOGIN_TEXTS, type RecoverTexts } from "./recover-tab";
import { CheckIcon, CodeField, ErrorText, Field, KeepTogether, Note, SignInFrame, SignInTextsContext, Submit, inputClass, useSignInIds } from "./sign-in-ui";

// One password reset for two pages (slice 2.2.6), as `SignInFlow` is one sign-in:
// the admin's (`/admin/recover`, canvas Recover admin variant, slice 1.5.0) and the
// general sign-in's (`/sign-in/recover`, captains so far). Email → emailed code →
// new password (signs out every other device) → 2-step code (authenticator, or a
// backup code instead) → back in. A new password alone never opens an account:
// Clerk still asks for the second factor, and the code step is the sign-in's own
// (SecondFactorForm). The canvas's resident variant (mobile number, no 2-step step)
// is for Phase 5a.
//
// Never reveals which emails have an account: an unknown email moves on to the code
// step like a real one ("If … has an account, we sent it a code"), and every code is
// then "wrong or expired". Clerk's "Strict" user enumeration protection keeps its
// own answers just as quiet.

const FLOW = ["find", "resetCode", "newPassword", "totp", "done"] as const;
type Step = (typeof FLOW)[number];

export type LoginHref = { pathname: "/admin/login" | "/sign-in"; query: Record<string, string> };

export type RecoverFlowProps = {
  /** `<SignInLogo />` from the server page. */
  logo: React.ReactNode;
  /** The page's message group (same keys in both); its sign-in's group comes with it. */
  texts: RecoverTexts;
  /** This page's sign-in, with the query it keeps (the admin's return page). */
  loginHref: LoginHref;
  /**
   * Where the done step's button leads (localised). Admin: the page asked for, or
   * the console. General sign-in: the sign-in itself, which sends a signed-in
   * account on to its page (a captain's join or My application) or refuses it.
   */
  doneHref: string;
  /** Server action once signed in: remember this browser had a session (admin: "Please sign in again"). */
  afterSignIn?: () => Promise<void>;
  /** The page's two tabs ("Forgot password" is this one). */
  tabs: React.ReactNode;
};

export function RecoverFlow(props: RecoverFlowProps) {
  return (
    <SignInTextsContext.Provider value={LOGIN_TEXTS[props.texts]}>
      <Flow {...props} />
    </SignInTextsContext.Provider>
  );
}

function Flow({ logo, texts, loginHref, doneHref, afterSignIn, tabs }: RecoverFlowProps) {
  // Same keys in both groups (RecoverTexts), and in their sign-ins' groups.
  const t = useTranslations(texts as "AdminRecover");
  const tLogin = useTranslations(LOGIN_TEXTS[texts] as "AdminLogin");
  const locale = useLocale();
  const router = useRouter();
  const clerk = useClerk();
  const { signIn } = useSignIn();
  const { session } = useSession();

  const [step, setStep] = useState<Step>("find");
  const [useBackup, setUseBackup] = useState(false);
  const [error, setError] = useState<SignInErrorKey | null>(null);
  const [errorDetail, setErrorDetail] = useState<SignInError>({ key: "generic" });
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [resent, setResent] = useState(false);
  // No reset attempt behind the code step (Clerk refused the email): the screens
  // carry on the same, and every code is "wrong or expired".
  const [noAttempt, setNoAttempt] = useState(false);
  const [doneUrl, setDoneUrl] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const ids = useSignInIds();

  // The sign-in can't finish here (Clerk asks to confirm this device with an emailed
  // code first, before 2-step is set up): the sign-in does that. No "password saved"
  // message: Clerk applies a new password only when its sign-in completes (2.2.6).
  function goToLogin() {
    setLeaving(true);
    router.push(getPathname({ href: loginHref, locale }));
  }

  // Arriving signed in (e.g. the back button after finishing): nothing to reset.
  // Checked once, when Clerk first loads: finishing the reset signs in on this page.
  const arrivalChecked = useRef(false);
  useEffect(() => {
    if (!clerk.loaded || arrivalChecked.current) return;
    arrivalChecked.current = true;
    if (!session) return;
    // A session still setting up 2-step: the login shows that step.
    router.replace(session.currentTask ? getPathname({ href: loginHref, locale }) : doneHref);
    // router, locale and the paths are stable for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clerk.loaded, session]);

  // With Cache Components, Next keeps a page it navigates away from alive but hidden
  // (React <Activity>), state included: start fresh when the visitor comes back.
  useLayoutEffect(
    () => () => {
      // Shown again later: don't move focus to the title then, only on a new step.
      firstRender.current = true;
      arrivalChecked.current = false;
      setStep("find");
      setUseBackup(false);
      setError(null);
      setBusy(false);
      setLeaving(false);
      setEmail("");
      setCode("");
      setPassword("");
      setResent(false);
      setNoAttempt(false);
      setDoneUrl(null);
    },
    [],
  );

  // A new step (or code mode): focus its title so screen readers announce it. Not
  // on the first render.
  const screen = step === "totp" && useBackup ? "backupCode" : step;
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    titleRef.current?.focus();
  }, [screen]);

  function moveTo(next: Step) {
    setError(null);
    setCode("");
    setUseBackup(false);
    setStep(next);
  }

  function switchCodeMode(backup: boolean) {
    setError(null);
    setUseBackup(backup);
  }

  /** Shows the message for a Clerk error on this step; a dead attempt starts over. */
  async function fail(err: unknown, wrongCodeAs?: SignInErrorKey) {
    const found = signInError(err);
    const { key, restart } = errorOnStep(found.key, step === "done" ? "totp" : step);
    if (restart && step === "totp") {
      await signIn.reset();
      // Locked: say so here, with the time it ends. Anything else (the attempt ran
      // out): the new password isn't saved yet, so the reset starts again.
      if (afterSecondFactorEnded(key) === "restart") {
        setResent(false);
        setNoAttempt(false);
        moveTo("find");
        setErrorDetail({ key: "resetExpired" });
        return setError("resetExpired");
      }
      setErrorDetail(found);
      return setError(key);
    }
    if (restart) {
      await signIn.reset();
      setResent(false);
      setNoAttempt(false);
      moveTo("find");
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

  const submitEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL.test(email.trim())) return setError("emailFormat");
    void run(async () => {
      const { error: createError } = await signIn.create({ identifier: email.trim() });
      const sendError = createError ? null : (await signIn.resetPasswordEmailCode.sendCode()).error;
      const start = recoverStart(createError ?? sendError);
      if (start.kind === "stop") {
        setErrorDetail(start.error);
        return setError(start.error.key);
      }
      setNoAttempt(start.kind === "noAttempt");
      setResent(false);
      moveTo("resetCode");
    });
  };

  const submitCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!SIX_DIGITS.test(code)) return setError("codeFormat");
    if (noAttempt) return setError("wrongCode");
    void run(async () => {
      const { error: verifyError } = await signIn.resetPasswordEmailCode.verifyCode({ code });
      if (verifyError) return fail(verifyError);
      if (signIn.status === "needs_new_password") return moveTo("newPassword");
      setError("generic");
    });
  };

  const resendCode = () =>
    run(async () => {
      if (!noAttempt) {
        const { error: sendError } = await signIn.resetPasswordEmailCode.sendCode();
        if (sendError) return fail(sendError);
      }
      setResent(true);
    });

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordLongEnough(password)) return setError("passwordTooShort");
    if (passwordTooLong(password)) return setError("passwordTooLong");
    void run(async () => {
      // Signs out every other session of this account (other devices, other admins' browsers).
      const { error: submitError } = await signIn.resetPasswordEmailCode.submitPassword({ password, signOutOfOtherSessions: true });
      if (submitError) return fail(submitError);
      setPassword("");
      switch (afterPassword(signIn.status, signIn.supportedSecondFactors)) {
        case "totp":
          return moveTo("totp");
        case "finish":
          // No second factor asked, so 2-step isn't set up yet (Clerk asks every
          // account that has it), and Clerk has already made this sign-in's session,
          // pending the setup: finish it, and Clerk goes to the page's task URL (the
          // sign-in's setup step) itself (docs/gotchas.md). Dropping the attempt
          // instead would leave that session behind, and the next sign-in would fail
          // with "session_exists" (2.2.6's e2e).
          return finishSignIn();
        case "email":
          // Clerk asks to confirm this device first (no 2-step yet): the login does it.
          await signIn.reset();
          return goToLogin();
        case "notAllowed":
          // No authenticator (admins and captains use one): leave no attempt behind.
          await signIn.reset();
          moveTo("find");
          return setError("notAllowed");
        case "generic":
          return setError("generic");
      }
    });
  };

  async function finishSignIn() {
    const { error: finalizeError } = await signIn.finalize({
      navigate: ({ session: finished, decorateUrl }) => {
        // A session still setting up 2-step. Not reached on our pages: both layouts
        // give Clerk a task URL, which wins over `navigate` (docs/gotchas.md). Kept
        // for a page without one: the sign-in sets it up.
        if (finished?.currentTask) return goToLogin();
        setDoneUrl(decorateUrl(doneHref));
        // A failure only loses the "Please sign in again" message later.
        if (afterSignIn) void afterSignIn().catch(() => undefined);
        moveTo("done");
      },
    });
    if (finalizeError) await fail(finalizeError);
  }

  function goOn() {
    const url = doneUrl ?? doneHref;
    setLeaving(true);
    if (url.startsWith("http")) window.location.href = url;
    else router.push(url);
  }

  const current = FLOW.indexOf(step);
  const title = t(`${screen}.title`);
  const lead =
    screen === "resetCode" ? t("resetCode.lead", { email: email.trim() }) : screen === "newPassword" ? t("newPassword.lead", { min: PASSWORD_MIN_LENGTH }) : t(`${screen}.lead`);

  return (
    <SignInFrame
      logo={logo}
      ids={ids}
      tabs={tabs}
      kicker={t("kicker")}
      titleStart={t("titleStart")}
      titleEnd={t("titleEnd")}
      intro={t("intro")}
      stepsLabel={t("stepsLabel")}
      steps={FLOW.map((id) => ({ id, label: t(`steps.${id}`) }))}
      current={current}
      rule={t("rule")}
      stepOf={tLogin("stepOf", { current: current + 1, total: FLOW.length })}
      title={title}
      titleRef={titleRef}
      lead={lead}
    >
      {!clerk.loaded ? (
        <p className="text-muted" role="status">
          {tLogin("loading")}
        </p>
      ) : step === "find" ? (
        <form onSubmit={submitEmail} noValidate className="flex flex-col gap-4">
          <Field label={t("find.email")}>
            <input
              type="email"
              name="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={error === "emailFormat"}
              aria-describedby={error ? ids.error : undefined}
              className={inputClass(error === "emailFormat")}
            />
          </Field>
          <ErrorText error={error} detail={errorDetail} />
          <Submit busy={busy || leaving}>{t("find.submit")}</Submit>
          <BackToLogin href={loginHref} label={t("backToLogin")} />
        </form>
      ) : step === "resetCode" ? (
        <form onSubmit={submitCode} noValidate className="flex flex-col gap-4">
          <CodeField label={t("resetCode.label")} value={code} onChange={setCode} invalid={!!error} />
          <p className="text-sm text-muted">
            <button type="button" onClick={resendCode} disabled={busy} className="min-h-11 font-semibold text-night underline hover:text-coral-dark">
              {resent ? t("resetCode.resent") : t("resetCode.resend")}
            </button>
          </p>
          <ErrorText error={error} detail={errorDetail} />
          <Submit busy={busy || leaving}>{t("resetCode.submit")}</Submit>
          <BackToLogin href={loginHref} label={t("backToLogin")} />
        </form>
      ) : step === "newPassword" ? (
        <form onSubmit={submitPassword} noValidate className="flex flex-col gap-4">
          {/* A hidden username field lets password managers save the new password for the right account. */}
          <input type="email" name="email" autoComplete="username" value={email.trim()} readOnly hidden />
          <Field label={t("newPassword.label", { min: PASSWORD_MIN_LENGTH })}>
            <input
              type="password"
              name="new-password"
              autoComplete="new-password"
              minLength={PASSWORD_MIN_LENGTH}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!error}
              aria-describedby={error ? ids.error : undefined}
              className={inputClass(!!error)}
            />
          </Field>
          <Note>{t("newPassword.note")}</Note>
          <ErrorText error={error} detail={errorDetail} />
          <Submit busy={busy || leaving}>{t("newPassword.submit")}</Submit>
          <BackToLogin href={loginHref} label={t("backToLogin")} />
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
        />
      ) : null}
      {clerk.loaded && step === "totp" ? <BackToLogin href={loginHref} label={t("backToLogin")} /> : null}
      {clerk.loaded && step === "done" ? (
        <div className="flex flex-col gap-4">
          {/* Rounded box, not a pill: in Bisaya it takes two lines at 360 px (1.5.0 design nit). */}
          <p className="inline-flex items-center gap-2 self-start rounded-2xl bg-night px-3.5 py-2 font-heading text-[13px] font-semibold text-white">
            <CheckIcon />
            <KeepTogether>{t("done.chip")}</KeepTogether>
          </p>
          <button
            type="button"
            onClick={goOn}
            disabled={leaving}
            aria-busy={leaving}
            className="h-[52px] rounded-full bg-coral px-6 font-heading text-[15px] font-semibold text-night hover:brightness-95 disabled:opacity-60"
          >
            {t("done.go")}
          </button>
        </div>
      ) : null}
    </SignInFrame>
  );
}

function BackToLogin({ href, label }: { href: LoginHref; label: string }) {
  return (
    <p className="text-sm">
      <Link href={href} className="inline-flex min-h-11 items-center font-semibold text-night underline hover:text-coral-dark">
        {label}
      </Link>
    </p>
  );
}
