"use client";

import { useClerk, useSession, useSignUp } from "@clerk/nextjs";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { emailAlreadyHasAccount, signInError, SIX_DIGITS, type SignInError } from "./sign-in-errors";
import { AlertIcon, CodeField, ErrorText, Field, inputClass, linkButton, secondaryButton, SignInFrame, SignInTextsContext, Submit, useSignInIds } from "./sign-in-ui";
import { BACKUP_PENDING } from "./backup-pending";
import { afterSetup } from "./after-setup";
import { AuthenticatorSetupForm, BackupCodesForm, type Totp } from "./TwoStepSetup";
import { PASSWORD_MIN_LENGTH, passwordLongEnough, passwordTooLong } from "@/lib/password-policy";
import type { BeginResult, ClaimResult } from "@/server/join/captain-join";
import type { FinishResult, StartResult } from "@/server/join/documents";
import type { JoinStart } from "@/server/join/join-start";
import type { SendResult } from "@/server/join/send-for-checking";
import type { ProofKind, ProofType } from "@/lib/proof-files";
import { JoinDocuments } from "./JoinDocuments";
import type { CodeCheckResult, InviteCard } from "@/server/join/invite-code";

// Canvas Join (role=captain, phase=2). Code (2.2.0) → invite card → password, which
// creates the sign-in account with a Clerk ticket and claims the invite (2.2.1) →
// authenticator app → backup codes → one fresh code from the app (confirm) →
// documents (2.2.2, JoinDocuments) with the attestation and "Send for checking" →
// sent (2.2.3). The code can come from the email's link (`#code=…`, read here in the
// browser and never sent in a URL) or be typed. The server decides everything; this
// shows it. The page's server render says where to start (join-start.ts): a captain
// coming back later goes straight to the documents or to "sent"; a session that
// hasn't finished 2-step goes to the sign-in page; anyone else is told it's another
// account.

const STEPS = ["invite", "password", "authenticator", "backup", "documents", "sent"] as const;
type Screen = "code" | "found" | "password" | "authenticator" | "backup" | "confirm" | "documents" | "sent" | "finishSetup" | "otherAccount";
const STEP_OF: Record<Screen, number> = {
  code: 0,
  found: 0,
  password: 1,
  authenticator: 2,
  backup: 3,
  confirm: 3,
  documents: 4,
  sent: 5,
  finishSetup: 2,
  otherAccount: 0,
};
/** The page sends an activated captain away first (slice 2.3.2). */
type ShownStart = Exclude<JoinStart, { kind: "captain" | "returned" }>;
const FIRST_SCREEN: Record<ShownStart["kind"], Screen> = {
  visitor: "code",
  "finish-setup": "finishSetup",
  documents: "documents",
  sent: "sent",
  "other-account": "otherAccount",
};

type JoinError = Exclude<CodeCheckResult["kind"], "valid"> | "taken" | "exists" | "application-open" | "email-mismatch";
const ERROR_KEY = {
  wrong: "wrong",
  used: "used",
  expired: "expired",
  revoked: "revoked",
  "rate-limited": "rateLimited",
  failed: "failed",
  taken: "taken",
  exists: "exists",
  "application-open": "applicationOpen",
  "email-mismatch": "emailMismatch",
} as const satisfies Record<JoinError, string>;

export function JoinCaptain(props: Parameters<typeof Join>[0]) {
  // The captain's sign-in texts (e.g. "Contact SkillsPinas", not "ask another admin").
  return (
    <SignInTextsContext.Provider value="SignIn">
      <Join {...props} />
    </SignInTextsContext.Provider>
  );
}

function Join({
  logo,
  start,
  checkCode,
  beginJoin,
  claimJoin,
  applicantReady,
  startDocumentUpload,
  finishDocumentUpload,
  sendApplication,
  homeHref,
  signInHref,
  applicationHref,
}: {
  /** `<SignInLogo />` from the server page. */
  logo: React.ReactNode;
  /** Where this browser starts, from the server (join-start.ts). */
  start: ShownStart;
  checkCode: (code: string) => Promise<CodeCheckResult>;
  /** "Continue": the code again and a sign-up ticket for the invite's email. */
  beginJoin: (code: string) => Promise<BeginResult>;
  /** Right after the sign-up: the new account claims the invite. */
  claimJoin: (code: string) => Promise<ClaimResult>;
  /** After 2-step: is this session a captain applicant? */
  applicantReady: () => Promise<boolean>;
  /** Documents step: a signed upload, then the byte check and the record (server actions). */
  startDocumentUpload: (input: { kind: ProofKind; type: ProofType; size: number }) => Promise<StartResult>;
  finishDocumentUpload: (input: { kind: ProofKind; path: string }) => Promise<FinishResult>;
  /** "Send for checking" (server action). */
  sendApplication: (input: { attested: boolean }) => Promise<SendResult>;
  /** Where "Sign out for now" leads (the home page in this language). */
  homeHref: string;
  /** The general sign-in, in this language. */
  signInHref: string;
  /** My application, in this language. */
  applicationHref: string;
}) {
  const t = useTranslations("JoinCaptain");
  const tSetup = useTranslations("TwoStepSetup");
  const format = useFormatter();
  const clerk = useClerk();
  const { signUp } = useSignUp();
  const { session } = useSession();
  const ids = useSignInIds();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [screen, setScreen] = useState<Screen>(FIRST_SCREEN[start.kind]);
  // The attestation names the barangay: the invite's, or the open application's.
  const [barangay, setBarangay] = useState(start.kind === "documents" ? start.application.barangay : "");
  const [uploading, setUploading] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<JoinError | null>(null);
  const [authError, setAuthError] = useState<SignInError | null>(null);
  const [invite, setInvite] = useState<InviteCard | null>(null);
  // Kept in memory only: the ticket is as good as the code.
  const [account, setAccount] = useState<{ email: string; ticket: string } | null>(null);
  const [password, setPassword] = useState("");
  const [signedUp, setSignedUp] = useState(false);
  // Clerk has made the account (even if finishing it failed): no way back to another code then.
  const [accountMade, setAccountMade] = useState(false);
  const [totp, setTotp] = useState<Totp | null>(null);
  const [totpAttempt, setTotpAttempt] = useState(0);
  const [authCode, setAuthCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  // Plain state, not useTransition: Clerk's own navigation (setActive, signOut) waits
  // for a React transition of its own to end, which can't happen while it runs inside
  // ours, so a step that navigates would hang for ever (docs/gotchas.md).
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const totpRequested = useRef(false);

  function moveTo(next: Screen) {
    setError(null);
    setAuthError(null);
    setScreen(next);
  }

  /** Runs one step; a thrown error (network, Clerk) shows the general message. */
  function run(step: () => Promise<void>) {
    // One step at a time (the ref also stops a second click before the re-render).
    if (running.current) return;
    running.current = true;
    // Cleared first, so the same message is announced again after a new try.
    setError(null);
    setAuthError(null);
    setPending(true);
    void (async () => {
      try {
        await step();
      } catch (err) {
        setAuthError(signInError(err));
      } finally {
        running.current = false;
        setPending(false);
      }
    })();
  }

  function check(value: string) {
    run(async () => {
      const result = await checkCode(value).catch((): CodeCheckResult => ({ kind: "failed" }));
      if (result.kind !== "valid") return setError(result.kind);
      setInvite(result.invite);
      setBarangay(result.invite.barangay);
      moveTo("found");
    });
  }

  // A code from the email's link: fill it in, take it out of the address bar (and so
  // out of history and anything copied from it), and check it once.
  useEffect(() => {
    // Only a visitor checks a code; someone signed in keeps the link for after signing out.
    if (start.kind !== "visitor") return;
    const match = /(?:^#|&)code=([^&]*)/.exec(window.location.hash);
    if (!match) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    let value = "";
    try {
      value = decodeURIComponent(match[1] ?? "");
    } catch {
      // A broken link: leave the box empty for typing.
    }
    if (!value) return;
    // The hash exists only in the browser: reading it while rendering would make the
    // server's HTML and the browser's differ, so the effect fills the box.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCode(value);
    check(value);
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A new screen moves focus to its title so screen readers announce it; back on
  // the code screen, focus goes to the box. Not on the first render.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (screen === "code") inputRef.current?.focus();
    else titleRef.current?.focus();
  }, [screen]);

  // Once the account exists, leaving loses the step (the code is Used by then):
  // the browser asks first. Signing in later to finish comes in slice 2.2.3.
  // On the documents step, only while a file is uploading.
  useEffect(() => {
    const setupStep = screen === "authenticator" || screen === "backup" || screen === "confirm";
    if (!setupStep && !(screen === "documents" && uploading)) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [screen, uploading]);

  // The authenticator step: ask Clerk for a new secret, once.
  useEffect(() => {
    if (screen !== "authenticator" || !session?.user || totpRequested.current) return;
    totpRequested.current = true;
    session.user
      .createTOTP()
      .then((created) => setTotp({ uri: created.uri ?? "", secret: created.secret ?? "" }))
      .catch((err: unknown) => {
        totpRequested.current = false;
        setAuthError(signInError(err));
      });
  }, [screen, session, totpAttempt]);

  function submitCode(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    check(code);
  }

  function useOtherCode() {
    setInvite(null);
    setAccount(null);
    setPassword("");
    setCode("");
    moveTo("code");
  }

  const continueJoin = () =>
    run(async () => {
      const result = await beginJoin(code).catch((): BeginResult => ({ kind: "failed" }));
      if (result.kind !== "ready") return setError(result.kind);
      setAccount({ email: result.email, ticket: result.ticket });
      moveTo("password");
    });

  function createAccount(event: FormEvent) {
    event.preventDefault();
    if (pending || !account) return;
    if (!signedUp) {
      if (!passwordLongEnough(password)) return setAuthError({ key: "passwordTooShort" });
      if (passwordTooLong(password)) return setAuthError({ key: "passwordTooLong" });
    }
    run(async () => {
      if (!signedUp) {
        // The password goes from here to Clerk only, never to our server.
        const { error: signUpError } = await signUp.create({ strategy: "ticket", ticket: account.ticket, password });
        if (signUpError) {
          if (emailAlreadyHasAccount(signUpError)) return setError("exists");
          return setAuthError(signInError(signUpError));
        }
        setAccountMade(true);
        if (signUp.status !== "complete") return setAuthError({ key: "generic" });
        // Stay here: the new session's "set up 2-step" task is this page's next step.
        // The join sets no taskUrls (AuthProvider), so Clerk calls this no-op instead
        // of navigating to a task page.
        const { error: finalizeError } = await signUp.finalize({ navigate: () => undefined });
        if (finalizeError) return setAuthError(signInError(finalizeError));
        setSignedUp(true);
        setPassword("");
      }
      // A retry after "failed" runs only this part again (it is safe to repeat).
      const claim = await claimJoin(code).catch((): ClaimResult => ({ kind: "failed" }));
      if (claim.kind === "claimed") return moveTo("authenticator");
      if (claim.kind === "failed" || claim.kind === "not-signed-in") return setError("failed");
      // Refused: the server deleted the new account; end its session here too.
      setSignedUp(false);
      setAccountMade(false);
      setAccount(null);
      setInvite(null);
      setScreen("code");
      setError(claim.kind);
      // A callback, not a redirect: this page has already gone back to the code step.
      await clerk.signOut(() => undefined).catch(() => undefined);
    });
  }

  function submitAuthenticatorCode(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!SIX_DIGITS.test(authCode)) return setAuthError({ key: "codeFormat" });
    const user = session?.user;
    if (!user) return setAuthError({ key: "generic" });
    run(async () => {
      const verified = await user.verifyTOTP({ code: authCode });
      setAuthCode("");
      // Clerk returns backup codes only here, once.
      const codes = verified.backupCodes ?? [];
      if (codes.length === 0) return afterBackup();
      // Until they are confirmed: after a reload, the sign-in page makes a new set.
      sessionStorage.setItem(BACKUP_PENDING, user.id);
      setBackupCodes(codes);
      moveTo("backup");
    });
  }

  async function replaceBackupCodes() {
    const user = session?.user;
    if (!user) return setAuthError({ key: "generic" });
    const created = await user.createBackupCode();
    setBackupCodes(created.codes);
  }

  function submitBackup(event: FormEvent) {
    event.preventDefault();
    if (pending || backupCodes.length === 0) return;
    if (!saved) return setAuthError({ key: "mustConfirm" });
    sessionStorage.removeItem(BACKUP_PENDING);
    run(afterBackup);
  }

  // Clerk counts setting up the authenticator as setup, not as a 2-step login: the
  // session has no verified second factor, and our database (RLS) and getApplicant
  // refuse it. So one fresh code from the app verifies it, unless Clerk already
  // counts one (decision 2026-12-18, like the admins' after-setup.ts).
  async function afterBackup() {
    const fresh = await session?.reload();
    if (afterSetup(fresh?.factorVerificationAge) === "console") return finish();
    moveTo("confirm");
  }

  function submitConfirm(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!SIX_DIGITS.test(authCode)) return setAuthError({ key: "codeFormat" });
    const current = session;
    if (!current) return setAuthError({ key: "generic" });
    run(async () => {
      await current.startVerification({ level: "second_factor" });
      const attempt = await current.attemptSecondFactorVerification({ strategy: "totp", code: authCode });
      setAuthCode("");
      if (attempt.status !== "complete") return setAuthError({ key: "generic" });
      // The new token (with the verified second factor) before the server reads it.
      await current.reload();
      await finish();
    });
  }

  async function finish() {
    // Clerk usually ends the "set up 2-step" task when the code is accepted;
    // otherwise re-activating the session ends it.
    if (session?.currentTask) await clerk.setActive({ session: session.id, navigate: () => undefined });
    if (!(await applicantReady())) return setError("failed");
    moveTo("documents");
  }

  // A shared phone must not keep the session (2.2.1 review). Clerk navigates when done.
  const signOutToHome = () =>
    run(async () => {
      await clerk.signOut({ redirectUrl: homeHref });
    });

  const step = STEP_OF[screen];
  const titles: Record<Screen, [string, string]> = {
    code: [t("code.title"), t("code.lead")],
    found: [t("found.title"), t("found.lead")],
    password: [t("password.title"), t("password.lead")],
    authenticator: [t("authenticator.title"), t("authenticator.lead")],
    backup: [t("backup.title"), t("backup.lead")],
    confirm: [t("confirm.title"), t("confirm.lead")],
    documents: [t("documents.title"), t("documents.lead")],
    sent: [t("sent.title"), t("sent.lead")],
    finishSetup: [t("finishSetup.title"), t("finishSetup.lead")],
    otherAccount: [t("otherAccount.title"), t("otherAccount.lead")],
  };
  // One error line per screen (one id): the join's own message, or a sign-in one.
  const errorLine = error ? (
    <p id={ids.error} role="alert" className="flex items-start gap-1.5 text-[13px] font-semibold text-error">
      <AlertIcon />
      {t(`error.${ERROR_KEY[error]}`)}
    </p>
  ) : (
    <ErrorText error={authError?.key ?? null} detail={authError ?? { key: "generic" }} />
  );

  return (
    <SignInFrame
      logo={logo}
      ids={ids}
      kicker={t("kicker")}
      titleStart={t("titleStart")}
      titleEnd={t("titleEnd")}
      intro={t("intro")}
      stepsLabel={t("stepsLabel")}
      steps={STEPS.map((id) => ({ id, label: t(`steps.${id}`) }))}
      current={step}
      rule={t("rule")}
      stepOf={screen === "sent" ? t("allDone") : t("stepOf", { current: step + 1, total: STEPS.length })}
      title={titles[screen][0]}
      titleRef={titleRef}
      lead={titles[screen][1]}
    >
      {screen === "found" && invite ? (
        <form
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending) continueJoin();
          }}
          noValidate
          className="flex flex-col gap-4"
        >
          <div className="flex items-center gap-3 rounded-[14px] border border-night bg-field px-3.5 py-3">
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-night font-heading text-sm font-semibold text-white"
            >
              {initials(invite.fullName)}
            </span>
            <span className="flex min-w-0 flex-col text-sm text-ink wrap-anywhere">
              <strong className="font-heading text-[15px] font-semibold text-ink">{invite.fullName}</strong>
              {t("found.role", { barangay: invite.barangay, city: invite.city })}
              <span className="text-muted">
                {t("found.until", {
                  date: format.dateTime(new Date(invite.expiresAt), { dateStyle: "medium", timeZone: "Asia/Manila" }),
                })}
              </span>
            </span>
          </div>
          {errorLine}
          <Submit busy={pending}>{t("found.continue")}</Submit>
          <button type="button" onClick={useOtherCode} disabled={pending} className={linkButton}>
            {t("found.other")}
          </button>
        </form>
      ) : screen === "password" && account ? (
        <form method="post" onSubmit={createAccount} noValidate className="flex flex-col gap-4">
          {/* Text, not a read-only box: a box cuts a long address off on a phone, and the
              captain has to check all of it (2.2.1 design check). */}
          <div role="group" aria-labelledby="join-email-label" aria-describedby="join-email-note" className="flex flex-col gap-1.5">
            <span id="join-email-label" className="text-[13px] font-semibold">
              {t("password.email")}
            </span>
            <span className="rounded-xl border border-field-border bg-field px-3.5 py-3 text-base text-ink wrap-anywhere">{account.email}</span>
          </div>
          {/* For password managers: the account name to save with the new password. */}
          <input type="email" name="email" value={account.email} readOnly autoComplete="username" tabIndex={-1} aria-hidden="true" className="sr-only" />
          <p id="join-email-note" className="-mt-2 text-[13px] text-muted">
            {t("password.emailNote")}
          </p>
          <Field label={t("password.label")}>
            <input
              type="password"
              name="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              readOnly={pending || signedUp}
              aria-invalid={authError?.key.startsWith("password") ? true : undefined}
              aria-describedby={`join-password-hint${authError || error ? ` ${ids.error}` : ""}`}
              className={inputClass(authError?.key.startsWith("password") ?? false)}
            />
          </Field>
          <p id="join-password-hint" className="-mt-2 text-[13px] text-muted">
            {t("password.hint", { min: PASSWORD_MIN_LENGTH })}
          </p>
          {/* Clerk's bot check (CAPTCHA) shows here when it needs a person to prove it;
              without this placeholder it falls back to an invisible check that can't be passed. */}
          <div id="clerk-captcha" />
          {errorLine}
          <Submit busy={pending}>{pending ? t("password.preparing") : t("password.submit")}</Submit>
          {/* The way back before the account exists (2.2.1 review): the code is still unused. */}
          {signedUp || accountMade ? null : (
            <button type="button" onClick={useOtherCode} disabled={pending} className={linkButton}>
              {t("found.other")}
            </button>
          )}
        </form>
      ) : screen === "authenticator" ? (
        <AuthenticatorSetupForm
          totp={totp}
          code={authCode}
          onCodeChange={setAuthCode}
          onSubmit={submitAuthenticatorCode}
          onRetry={() => setTotpAttempt((n) => n + 1)}
          onlyNote={t("authenticator.only")}
          error={authError?.key ?? (error ? "generic" : null)}
          errorDetail={authError ?? { key: "generic" }}
          onCopyFailed={() => setAuthError({ key: "copyFailed" })}
          busy={pending}
        />
      ) : screen === "backup" ? (
        <BackupCodesForm
          codes={backupCodes}
          saved={saved}
          onSavedChange={setSaved}
          onSubmit={submitBackup}
          onRetry={() => run(replaceBackupCodes)}
          fileHeader={t("backup.fileHeader")}
          error={authError?.key ?? (error ? "generic" : null)}
          errorDetail={authError ?? { key: "generic" }}
          errorId={ids.error}
          onCopyFailed={() => setAuthError({ key: "copyFailed" })}
          busy={pending}
        />
      ) : screen === "confirm" ? (
        <form method="post" onSubmit={submitConfirm} noValidate className="flex flex-col gap-4">
          <CodeField label={tSetup("setup.label")} value={authCode} onChange={setAuthCode} invalid={authError !== null || error !== null} />
          {errorLine}
          <Submit busy={pending}>{pending ? t("confirm.checking") : t("confirm.submit")}</Submit>
        </form>
      ) : screen === "sent" ? (
        <div className="flex flex-col gap-4">
          <span className="self-start rounded-full border border-sun-light-bg bg-sun-wash px-3 py-1 font-heading text-[11px] font-semibold tracking-[.08em] text-ink">
            {t("sent.chip")}
          </span>
          <ol className="flex flex-col border-t border-border">
            {(["check", "result", "setup"] as const).map((item, index) => (
              <li key={item} className="flex items-baseline gap-3 border-b border-border py-2.5 text-sm text-ink">
                <span aria-hidden="true" className="font-heading text-[13px] font-semibold text-coral-dark">
                  {index + 1}
                </span>
                {t(`sent.next.${item}`)}
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2.5">
            <a
              href={applicationHref}
              className="inline-flex min-h-[52px] items-center justify-center py-3 text-center leading-tight rounded-full bg-night px-6 font-heading text-[15px] font-semibold text-white hover:brightness-110"
            >
              {t("sent.application")}
            </a>
            <button type="button" onClick={signOutToHome} disabled={pending} className={secondaryButton}>
              {t("sent.signOut")}
            </button>
          </div>
          {error || authError ? errorLine : null}
        </div>
      ) : screen === "finishSetup" ? (
        <div className="flex flex-col gap-4">
          <a
            href={signInHref}
            className="inline-flex min-h-[52px] items-center justify-center py-3 text-center leading-tight self-start rounded-full bg-coral px-6 font-heading text-[15px] font-semibold text-night hover:brightness-95"
          >
            {t("finishSetup.go")}
          </a>
        </div>
      ) : screen === "otherAccount" ? (
        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={() =>
              // Back to this page signed out, with the email's #code link if there was one.
              run(async () => {
                // The same address (only the #code differs, or not even that) would not
                // reload the page: reload it, keeping the email's #code link.
                await clerk.signOut(() => window.location.reload());
              })
            }
            disabled={pending}
            aria-busy={pending}
            className="inline-flex min-h-[52px] items-center justify-center py-3 text-center leading-tight self-start rounded-full bg-coral px-6 font-heading text-[15px] font-semibold text-night hover:brightness-95 disabled:opacity-60"
          >
            {t("otherAccount.signOut")}
          </button>
          {error || authError ? errorLine : null}
        </div>
      ) : screen === "documents" ? (
        <div className="flex flex-col gap-4">
          <JoinDocuments
            barangay={barangay}
            initial={start.kind === "documents" ? start.application.documents : undefined}
            startUpload={startDocumentUpload}
            finishUpload={finishDocumentUpload}
            sendApplication={sendApplication}
            onSent={() => moveTo("sent")}
            signInHref={signInHref}
            signingOut={pending}
            onBusyChange={setUploading}
            onSignOut={signOutToHome}
          />
          {error || authError ? errorLine : null}
        </div>
      ) : (
        // method="post" and no name on the box: a click before React loads must never
        // put the code in a URL (server logs, history).
        <form method="post" onSubmit={submitCode} noValidate className="flex flex-col gap-4">
          <Field label={t("code.label")}>
            <input
              ref={inputRef}
              value={code}
              onChange={(event) => {
                setCode(event.target.value.slice(0, 32));
                setError(null);
              }}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={32}
              // Read-only while a check runs, so its answer always matches what is in the box.
              readOnly={pending}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? ids.error : undefined}
              className={`${inputClass(error !== null)} font-heading text-lg font-semibold tracking-[.12em] uppercase`}
            />
          </Field>
          {errorLine}
          <Submit busy={pending}>{pending ? t("code.checking") : t("code.submit")}</Submit>
        </form>
      )}
    </SignInFrame>
  );
}

/** First letters of the first and last word ("Juana Dela Cruz" → "JC"). */
function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}
