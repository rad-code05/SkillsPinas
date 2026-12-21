"use client";

import { useClerk, useSession, useSignIn } from "@clerk/nextjs";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, getPathname } from "@/i18n/navigation";
import { afterPassword } from "./after-password";
import { afterSetup } from "./after-setup";
import { BACKUP_PENDING } from "./backup-pending";
import { RECOVER_TAB_PARAM } from "./recover-tab";
import { SecondFactorForm } from "./SecondFactorForm";
import { AuthenticatorSetupForm, BackupCodesForm, type Totp } from "./TwoStepSetup";
import { EMAIL, SIX_DIGITS, errorOnStep, signInError, type SignInError, type SignInErrorKey, type SignInStep } from "./sign-in-errors";
import {
  AlertIcon,
  CodeField,
  ErrorText,
  Field,
  KeepTogether,
  Note,
  Notice,
  SignInFrame,
  SignInTextsContext,
  Submit,
  inputClass,
  linkButton,
  secondaryButton,
  useSignInIds,
  type SignInTexts,
} from "./sign-in-ui";
import type { ApplicantAccountCheck } from "@/server/auth/service";
import type { ClaimResult } from "@/server/join/captain-join";
import type { CodeCheckResult } from "@/server/join/invite-code";

// One sign-in flow for two pages (slice 2.2.3): the admin sign-in (`AdminSignIn`,
// canvas Join admin variant) and the general sign-in `/sign-in` (canvas Auth, email
// and password only; captains so far):
// - returning (AdminLogin, story 1.4): email + password → authenticator code (or a
//   backup code instead, each works once) → the page;
// - first time (AdminFirstLogin, story 1.3; a captain who reloaded during the join's
//   2-step setup): email + password → emailed code (Clerk Device Trust, new device) →
//   [invite code, captains whose claim never ran] → authenticator setup (Clerk
//   "setup-mfa" session task) → backup codes → the page.
// Which one only shows after the password; the hero starts with the returning
// steps, the everyday case. "Forgot?" opens the password reset (AdminRecover; for
// captains in slice 2.2.5).

type Step = SignInStep;
const FLOWS = {
  returning: ["signin", "totp", "done"],
  first: ["signin", "email", "setup", "backup", "done"],
  claim: ["signin", "email", "invite", "setup", "backup", "done"],
} as const satisfies Record<string, readonly (Step | "done")[]>;

export type RecoverHref = { pathname: "/admin/recover"; query: Record<string, string> };

/** Where a finished sign-in goes, from the page's server action. */
export type SignInDestination = { kind: "go"; href: string } | { kind: "sign-in-again" } | { kind: "refused" } | { kind: "failed" };

/** The general sign-in's invite step (captains): the join's code check and claim. */
export type InviteClaim = {
  checkCode: (code: string) => Promise<CodeCheckResult>;
  claim: (code: string) => Promise<ClaimResult>;
};

type InviteError = Exclude<CodeCheckResult["kind"], "valid"> | "taken" | "applicationOpen" | "emailMismatch";
const INVITE_ERROR_KEY = {
  wrong: "wrong",
  used: "used",
  expired: "expired",
  revoked: "revoked",
  "rate-limited": "rateLimited",
  failed: "failed",
  taken: "taken",
  applicationOpen: "applicationOpen",
  emailMismatch: "emailMismatch",
} as const satisfies Record<InviteError, string>;

export type SignInFlowProps = {
  /** `<SignInLogo />` from the server page. */
  logo: React.ReactNode;
  /** The page's message group (same keys in both). */
  texts: SignInTexts;
  /** This page, unlocalised: where a sign-out leaves the browser. */
  loginPath: "/admin/login" | "/sign-in";
  /** Kept on the page's address when signing out here (the admin's return page). */
  loginQuery?: Record<string, string>;
  notAllowed: boolean;
  /** The session ended (or was ended): "Please sign in again". */
  expired: boolean;
  /** Sent here by the password reset to finish signing in with the new password. */
  passwordChanged: boolean;
  /** Sent back here after turning on 2-step on a trusted device: log in with the new authenticator. */
  authenticatorSetUp: boolean;
  /** "Forgot?": the password reset, keeping the page to return to. None: no link. */
  recoverHref?: RecoverHref;
  /** Server action, before 2-step setup: may this (pending) account go on? Refused ones are signed out by it. */
  checkAccount: () => Promise<ApplicantAccountCheck>;
  /** Server action, once signed in: where to go. */
  destination: () => Promise<SignInDestination>;
  /** The invite step, for accounts whose invite claim never ran (general sign-in only). */
  invite?: InviteClaim;
};

export function SignInFlow(props: SignInFlowProps) {
  return (
    <SignInTextsContext.Provider value={props.texts}>
      <Flow {...props} />
    </SignInTextsContext.Provider>
  );
}

function Flow({
  logo,
  texts,
  loginPath,
  loginQuery = {},
  notAllowed,
  expired,
  passwordChanged,
  authenticatorSetUp,
  recoverHref,
  checkAccount,
  destination,
  invite,
}: SignInFlowProps) {
  // Same keys in both groups (SignInTexts).
  const t = useTranslations(texts as "AdminLogin");
  // The invite step's own texts (general sign-in only) and the join's code messages.
  const tSign = useTranslations("SignIn");
  const tJoin = useTranslations("JoinCaptain");
  const locale = useLocale();
  const router = useRouter();
  const clerk = useClerk();
  const { signIn } = useSignIn();
  const { session } = useSession();

  // A session that still has to set up 2-step always shows the setup step (also
  // after a reload, or when Clerk finishes the sign-in into that task itself);
  // only the backup codes, shown after setup but before the task ends, come later.
  // The invite step also comes before setup (the account must claim its invite first).
  const [movedTo, setMovedTo] = useState<Step | null>(null);
  const [needsInvite, setNeedsInvite] = useState(false);
  const pendingSetup = session?.currentTask?.key === "setup-mfa";
  const step: Step = movedTo === "backup" || movedTo === "invite" ? movedTo : pendingSetup ? "setup" : (movedTo ?? "signin");
  const flow: readonly (Step | "done")[] =
    step === "signin" || step === "totp" ? FLOWS.returning : needsInvite ? FLOWS.claim : FLOWS.first;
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
  const [inviteCode, setInviteCode] = useState("");
  const [inviteError, setInviteError] = useState<InviteError | null>(null);
  const [resent, setResent] = useState(false);
  const [totp, setTotp] = useState<Totp | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [totpAttempt, setTotpAttempt] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const totpRequested = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const ids = useSignInIds();

  // Clerk sends the browser to "/" after signing out unless told where to go:
  // stay on this page, with the "can't open …" message if refused.
  function signOutHere(reason?: "not-allowed" | "authenticator-set-up") {
    const href = { pathname: loginPath, query: reason ? { ...loginQuery, reason } : loginQuery };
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

  // Signed in: the page's server action says where to (the admin console or the
  // page asked for; a captain's join or My application).
  // `arriving`: already signed in on arrival, nothing on screen to keep busy (and no
  // state set inside the arrival effect).
  function goToPage(decorateUrl?: (url: string) => string, arriving = false) {
    // The page renders on the server: keep the button busy until it arrives.
    if (!arriving) setLeaving(true);
    void destination()
      .catch((): SignInDestination => ({ kind: "failed" }))
      .then(async (where) => {
        if (where.kind === "go") {
          const url = decorateUrl ? decorateUrl(where.href) : where.href;
          if (url.startsWith("http")) window.location.href = url;
          else if (arriving) router.replace(url);
          else router.push(url);
          return;
        }
        if (where.kind === "sign-in-again") return signInAgain();
        if (where.kind === "refused") {
          // Signed out before the message shows: leaving the page as soon as it
          // appears must not keep the session (found by e2e, 2.2.3 review).
          await signOutHere("not-allowed").catch(() => undefined);
          moveTo("signin");
          setError("notAllowed");
        } else {
          setError("generic");
        }
        setLeaving(false);
      });
  }

  // No verified second factor in this session (the authenticator was just set up, on
  // a device Clerk already trusts, or a reload after setting it up): the page would
  // refuse this session, so log in once more with a code from the new authenticator.
  async function signInAgain() {
    setLeaving(true);
    await signOutHere("authenticator-set-up");
    // Only the query changes, so this page stays mounted: start the sign-in again.
    totpRequested.current = false;
    setTotp(null);
    setBackupCodes([]);
    setSaved(false);
    setLeaving(false);
    moveTo("signin");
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
    if (notAllowed) void signOutHere("not-allowed");
    else if (!session.currentTask && sessionStorage.getItem(BACKUP_PENDING) === session.user.id) {
      // Clerk makes backup codes only in a session with a verified second factor. A
      // session from the captain join's sign-up has none: sign in once more with a
      // code from the app first; the new codes come right after that (finishSignIn).
      if (afterSetup(session.factorVerificationAge) === "signInAgain") queueMicrotask(() => void signInAgain());
      else void replaceBackupCodes();
    } else if (!session.currentTask) {
      // Still signed in (e.g. a stale token sent here, or back from the join): go on.
      // The admin page's action remembers the session again (the login's request may
      // have cleared the marker).
      // After this render (Clerk's state is settled), not inside the effect itself.
      queueMicrotask(() => goToPage(undefined, true));
    }
    // router and destination are stable for this page.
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
      setNeedsInvite(false);
      setInviteCode("");
      setInviteError(null);
    },
    [],
  );

  // Entering the setup step: first make sure this account may go on at all (a
  // non-admin must not add an authenticator on the admin sign-in; the server ends
  // its session; an account whose invite claim never ran claims it first), then ask
  // Clerk for a new authenticator secret, once.
  useEffect(() => {
    if (step !== "setup" || !session?.user || totpRequested.current) return;
    totpRequested.current = true;
    const user = session.user;
    checkAccount()
      .then(async (answer) => {
        if (answer === "needs-invite" && invite) {
          totpRequested.current = false;
          setNeedsInvite(true);
          setInviteError(null);
          return setMovedTo("invite");
        }
        if (answer !== "allowed") {
          totpRequested.current = false;
          await signOutHere("not-allowed").catch(() => undefined);
          moveTo("signin");
          setError("notAllowed");
          return;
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
  async function replaceBackupCodes(signedInUser?: { createBackupCode: () => Promise<{ codes: string[] }> }) {
    // Right after a sign-in the hook's session may not have caught up yet: that
    // sign-in's own user is passed in.
    const user = signedInUser ?? session?.user;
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
        // Backup codes shown but never confirmed (a reload on that step): a new set first.
        if (finished && sessionStorage.getItem(BACKUP_PENDING) === finished.user?.id) return void replaceBackupCodes(finished.user);
        goToPage(decorateUrl);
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
      if (notAllowed) router.replace(getPathname({ href: { pathname: loginPath, query: loginQuery }, locale }));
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
    // after another admin removed the authenticator): sign in once more.
    const fresh = await session?.reload();
    if (afterSetup(fresh?.factorVerificationAge) === "signInAgain") return signInAgain();
    // Usually Clerk has already ended the "setup-mfa" task when the code was
    // accepted (and after a reload there is none): then there is nothing to wait for.
    if (!session?.currentTask) return goToPage();
    // Otherwise re-activating the session ends it.
    await clerk.setActive({
      session: session?.id,
      navigate: ({ decorateUrl }) => goToPage(decorateUrl),
    });
  }

  // The invite step: the code is checked first (a typo must not cost the account:
  // a refused claim deletes it), then claimed by this account. Then the setup.
  const submitInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite || busy) return;
    setInviteError(null);
    void run(async () => {
      const checked = await invite.checkCode(inviteCode).catch((): CodeCheckResult => ({ kind: "failed" }));
      if (checked.kind !== "valid") return setInviteError(checked.kind);
      const claimed = await invite.claim(inviteCode).catch((): ClaimResult => ({ kind: "failed" }));
      if (claimed.kind === "claimed") {
        setInviteCode("");
        // Back to the setup step (still Clerk's task): the account check now says allowed.
        totpRequested.current = false;
        setMovedTo(null);
        return;
      }
      if (claimed.kind === "rate-limited") return setInviteError("rate-limited");
      if (claimed.kind === "failed" || claimed.kind === "not-signed-in") return setInviteError("failed");
      // A final refusal: the server deleted this account (or it belongs to someone).
      // Sign out first: while Clerk's setup task is still on, moving to the sign-in
      // step would fall back to the setup step and check the deleted account again.
      await clerk.signOut(() => undefined).catch(() => undefined);
      setInviteError(
        claimed.kind === "taken"
          ? "taken"
          : claimed.kind === "application-open"
            ? "applicationOpen"
            : claimed.kind === "email-mismatch"
              ? "emailMismatch"
              : claimed.kind,
      );
      setNeedsInvite(false);
      totpRequested.current = false;
      setMovedTo("signin");
    });
  };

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
      setNeedsInvite(false);
      moveTo("signin");
    });

  // The invite step's own message (the join's texts), or a sign-in one.
  const inviteErrorLine = inviteError ? (
    <p id={ids.error} role="alert" className="flex items-start gap-1.5 text-[13px] font-semibold text-error">
      <AlertIcon />
      <KeepTogether>{tJoin(`error.${INVITE_ERROR_KEY[inviteError]}`)}</KeepTogether>
    </p>
  ) : null;

  const current = flow.indexOf(step);
  const title = screen === "invite" ? tSign("invite.title") : t(`${screen}.title`);
  // Only once Clerk has loaded and found no session: a live session whose
  // short-lived token ran out (background tab) also arrives here, and Clerk then
  // refreshes it and goes on to the page.
  const showExpired = expired && clerk.loaded && !session && step === "signin" && !error;
  const showPasswordChanged = passwordChanged && clerk.loaded && (step === "signin" || step === "setup") && !error;
  const showAuthenticatorSetUp = authenticatorSetUp && clerk.loaded && !session && step === "signin" && !error;

  return (
    <SignInFrame
      logo={logo}
      ids={ids}
      kicker={t("kicker")}
      titleStart={t("titleStart")}
      titleEnd={t("titleEnd")}
      intro={t("intro")}
      stepsLabel={t("stepsLabel")}
      steps={flow.map((id) => ({ id, label: id === "invite" ? tSign("steps.invite") : t(`steps.${id}`) }))}
      current={current}
      rule={t("rule")}
      stepOf={t("stepOf", { current: current + 1, total: flow.length })}
      title={title}
      titleRef={titleRef}
      lead={screen === "invite" ? tSign("invite.lead") : t(`${screen}.lead`)}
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
              {recoverHref ? (
                <Link href={recoverHref} className="[grid-area:link] -my-3 inline-flex min-h-11 items-center text-[13px] font-semibold text-night underline hover:text-coral-dark">
                  {t("signin.forgot")}
                </Link>
              ) : null}
            </div>
            <Note>
              {t.rich("signin.note", {
                // The general sign-in's note links to the captain join (the admin's has no link).
                // Not prefetched: a copy fetched while signed out would be reused after
                // the sign-in, showing the code step instead of the documents (2.2.3 e2e).
                join: (chunks) => (
                  <Link href="/join" prefetch={false} className="font-semibold text-night underline hover:text-coral-dark">
                    {chunks}
                  </Link>
                ),
              })}
            </Note>
            {inviteErrorLine ?? <ErrorText error={error} detail={errorDetail} />}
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
            lostHref={recoverHref ? { ...recoverHref, query: { ...recoverHref.query, [RECOVER_TAB_PARAM]: "authenticator" } } : undefined}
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
        ) : step === "invite" ? (
          <form onSubmit={submitInvite} noValidate className="flex flex-col gap-4">
            <Field label={tJoin("code.label")}>
              <input
                value={inviteCode}
                onChange={(e) => {
                  setInviteCode(e.target.value.slice(0, 32));
                  setInviteError(null);
                }}
                autoComplete="off"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={32}
                readOnly={busy}
                aria-invalid={inviteError ? true : undefined}
                aria-describedby={inviteError || error ? ids.error : undefined}
                className={`${inputClass(inviteError !== null)} font-heading text-lg font-semibold tracking-[.12em] uppercase`}
              />
            </Field>
            {inviteErrorLine ?? <ErrorText error={error} detail={errorDetail} />}
            <Submit busy={busy || leaving}>{busy ? tJoin("code.checking") : tSign("invite.submit")}</Submit>
            <button type="button" onClick={switchAccount} disabled={busy || leaving} className={linkButton}>
              {t("setup.otherAccount")}
            </button>
          </form>
        ) : step === "setup" ? (
          <AuthenticatorSetupForm
            totp={totp}
            code={code}
            onCodeChange={setCode}
            onSubmit={submitAuthenticatorCode}
            onRetry={() => setTotpAttempt((n) => n + 1)}
            onlyNote={t("setup.only")}
            error={error}
            errorDetail={errorDetail}
            onCopyFailed={() => setError("copyFailed")}
            busy={busy || leaving}
            otherAccount={{ label: t("setup.otherAccount"), onClick: switchAccount }}
          />
        ) : (
          <BackupCodesForm
            codes={backupCodes}
            saved={saved}
            onSavedChange={setSaved}
            onSubmit={submitBackup}
            onRetry={() => run(replaceBackupCodes)}
            fileHeader={t("backup.fileHeader")}
            error={error}
            errorDetail={errorDetail}
            errorId={ids.error}
            onCopyFailed={() => setError("copyFailed")}
            busy={busy || leaving}
          />
        )}
    </SignInFrame>
  );
}
