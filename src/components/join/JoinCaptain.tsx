"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { AlertIcon, Field, inputClass, linkButton, SignInFrame, Submit, useSignInIds } from "@/components/auth/sign-in-ui";
import type { CodeCheckResult, InviteCard } from "@/server/join/invite-code";

// Canvas Join (role=captain, phase=2), step 1: the invite code. Slice 2.2.0 ends at
// the invite card; 2.2.1 adds the password step after it. The code can come from
// the email's link (`#code=…`, read here in the browser and never sent in a URL)
// or be typed. The server decides everything; this only shows the answer.

const STEPS = ["invite", "password", "authenticator", "backup", "documents", "sent"] as const;

type ErrorKind = Exclude<CodeCheckResult["kind"], "valid">;
const ERROR_KEY = {
  wrong: "wrong",
  used: "used",
  expired: "expired",
  revoked: "revoked",
  "rate-limited": "rateLimited",
  failed: "failed",
} as const satisfies Record<ErrorKind, string>;

export function JoinCaptain({ checkCode }: { checkCode: (code: string) => Promise<CodeCheckResult> }) {
  const t = useTranslations("JoinCaptain");
  const format = useFormatter();
  const ids = useSignInIds();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<ErrorKind | null>(null);
  const [invite, setInvite] = useState<InviteCard | null>(null);
  const [pending, startTransition] = useTransition();

  function check(value: string) {
    // Cleared first, so the same message is announced again after a new try.
    setError(null);
    startTransition(async () => {
      let result: CodeCheckResult;
      try {
        result = await checkCode(value);
      } catch {
        result = { kind: "failed" };
      }
      if (result.kind === "valid") {
        setError(null);
        setInvite(result.invite);
      } else {
        setError(result.kind);
      }
    });
  }

  // A code from the email's link: fill it in, take it out of the address bar (and so
  // out of history and anything copied from it), and check it once.
  useEffect(() => {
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
  // the code screen, focus goes to the box.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (invite) titleRef.current?.focus();
    else inputRef.current?.focus();
  }, [invite]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    check(code);
  }

  function useOtherCode() {
    setInvite(null);
    setCode("");
    setError(null);
  }

  const screen = invite ? "found" : "code";
  return (
    <SignInFrame
      ids={ids}
      kicker={t("kicker")}
      titleStart={t("titleStart")}
      titleEnd={t("titleEnd")}
      intro={t("intro")}
      stepsLabel={t("stepsLabel")}
      steps={STEPS.map((id) => ({ id, label: t(`steps.${id}`) }))}
      current={0}
      rule={t("rule")}
      stepOf={t("stepOf", { current: 1, total: STEPS.length })}
      title={t(`${screen}.title`)}
      titleRef={titleRef}
      lead={t(`${screen}.lead`)}
    >
      {invite ? (
        <div className="flex flex-col gap-4">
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
          <p className="text-sm text-muted">{t("found.next")}</p>
          <button type="button" onClick={useOtherCode} className={linkButton}>
            {t("found.other")}
          </button>
        </div>
      ) : (
        // method="post" and no name on the box: a click before React loads must never
        // put the code in a URL (server logs, history).
        <form method="post" onSubmit={submit} noValidate className="flex flex-col gap-4">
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
          <p id={ids.error} role="alert" className="empty:hidden flex items-start gap-1.5 text-[13px] font-semibold text-error">
            {error ? (
              <>
                <AlertIcon />
                {t(`error.${ERROR_KEY[error]}`)}
              </>
            ) : null}
          </p>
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
