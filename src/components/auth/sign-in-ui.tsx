"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Fragment, createContext, useContext, useId, type Ref } from "react";
import { splitKeepTogether } from "@/lib/keep-together";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH } from "@/lib/password-policy";
import type { SignInError, SignInErrorKey } from "./sign-in-errors";

// Building blocks shared by the admin sign-in and the admin password reset
// (canvas: Join admin variant, Recover admin variant): the two-column frame, form
// fields, the error line, buttons and the one stroke icon set.

/** Element ids of one sign-in card. Made per page with useId(): Next keeps a page it
 * leaves alive but hidden, so fixed ids would appear twice (login and reset) and
 * aria-labelledby / aria-describedby could point at the hidden page. */
export type SignInIds = { title: string; error: string };

export function useSignInIds(): SignInIds {
  const title = useId();
  const error = useId();
  return { title, error };
}

export const SignInIdsContext = createContext<SignInIds>({ title: "sign-in-title", error: "sign-in-error" });

/** Plain text where "2-step" and "6-digit" never break at their hyphen (one span,
 * so it stays a single item inside the flex rows below). Rich text (t.rich: an array
 * of strings and elements) gets the same for each string part, inside one span;
 * elements pass through (wrap their own text, e.g. a link's chunks, where needed). */
export function KeepTogether({ children }: { children: React.ReactNode }) {
  if (Array.isArray(children)) {
    return (
      <span>
        {children.map((child, index) => (
          <Fragment key={index}>{typeof child === "string" ? <KeepTogether>{child}</KeepTogether> : child}</Fragment>
        ))}
      </span>
    );
  }
  if (typeof children !== "string") return children;
  const parts = splitKeepTogether(children);
  if (!parts.some((part) => part.keep)) return children;
  return (
    <span>
      {parts.map((part, index) =>
        part.keep ? (
          <span key={index} className="whitespace-nowrap">
            {part.text}
          </span>
        ) : (
          part.text
        ),
      )}
    </span>
  );
}

/**
 * The hero on the left (kicker, title, intro, numbered steps, rule) and the white
 * card on the right (step x of y, title, lead, then the step's form).
 */
export function SignInFrame({
  kicker,
  titleStart,
  titleEnd,
  intro,
  stepsLabel,
  steps,
  current,
  rule,
  stepOf,
  title,
  titleRef,
  lead,
  notice,
  tabs,
  ids,
  logo,
  children,
}: {
  ids: SignInIds;
  /** The full logo (`<SignInLogo />`), rendered by the server page: kept out of the browser bundle. */
  logo: React.ReactNode;
  kicker: string;
  titleStart: string;
  titleEnd: string;
  intro: string;
  stepsLabel: string;
  /** Step names in order; `current` is the index of the one on screen. */
  steps: { id: string; label: string }[];
  current: number;
  rule: string;
  stepOf: string;
  title: string;
  titleRef: Ref<HTMLHeadingElement>;
  lead: string;
  /** A status line under the lead (e.g. "Please sign in again"). */
  notice?: React.ReactNode;
  /** Tabs at the top of the card (the recovery page's two ways back in). */
  tabs?: React.ReactNode;
  children: React.ReactNode;
}) {
  // A title ends with a coral full stop, or its own question mark in coral.
  const question = title.endsWith("?");
  return (
    // Below 1024 px the card comes right after the title, the steps under it (user,
    // 2026-12-18: the form stays above the fold on tablets); from 1024 px two columns.
    <div className="grid w-full grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:grid-rows-[auto_1fr] lg:gap-x-16">
      <div className="flex flex-col gap-4 lg:col-start-1 lg:row-start-1 lg:pt-6">
        {logo}
        <p className="font-heading text-xs font-medium uppercase tracking-[.28em] text-mist">{kicker}</p>
        <h1 className="font-heading text-[clamp(1.75rem,8.5vw,2rem)] font-bold leading-[1.02] tracking-[-0.03em] sm:text-6xl">
          <span className="text-mist/80">{titleStart}</span>{" "}
          {/* The ending and its full stop stay on one line ("pag-usab." never breaks at its hyphen). */}
          <span className="whitespace-nowrap">
            {titleEnd}
            <span className="text-coral">.</span>
          </span>
        </h1>
        <p className="hidden max-w-xl text-lg text-white md:block">
          <KeepTogether>{intro}</KeepTogether>
        </p>
      </div>

      <section
        aria-labelledby={ids.title}
        className="on-light flex w-full max-w-[30rem] flex-col gap-5 rounded-[20px] bg-surface p-6 text-ink shadow-[0_24px_60px_rgba(11,43,54,.35)] sm:p-8 lg:col-start-2 lg:row-span-2 lg:row-start-1"
      >
        {tabs}
        <p className="font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted">{stepOf}</p>
        <div className="flex flex-col gap-2">
          <h2 id={ids.title} ref={titleRef} tabIndex={-1} className="outline-none font-heading text-[1.75rem] font-semibold leading-tight tracking-[-0.02em] text-balance sm:text-[2rem]">
            <KeepTogether>{question ? title.slice(0, -1) : title}</KeepTogether>
            <span className="text-coral">{question ? "?" : "."}</span>
          </h2>
          <p className="text-muted">
            <KeepTogether>{lead}</KeepTogether>
          </p>
          {notice}
        </div>
        <SignInIdsContext value={ids}>{children}</SignInIdsContext>
      </section>

      <div className="flex flex-col gap-4 lg:col-start-1 lg:row-start-2">
        <ol aria-label={stepsLabel} className="hidden max-w-xl border-t border-white/25 md:block">
          {steps.map(({ id, label }, index) => {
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
                <KeepTogether>{label}</KeepTogether>
              </li>
            );
          })}
        </ol>
        <p className="flex max-w-xl items-start gap-2.5 text-sm text-mist">
          <ShieldIcon />
          <KeepTogether>{rule}</KeepTogether>
        </p>
      </div>
    </div>
  );
}

/** Status line under a step's lead (part of the lead: small gap, no box). */
export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="mt-1 flex items-start gap-1.5 text-[13px] font-semibold text-muted">
      <InfoIcon />
      <KeepTogether>{children}</KeepTogether>
    </p>
  );
}

export const inputClass = (invalid: boolean) =>
  `h-12 rounded-xl border bg-field px-3.5 text-base text-ink ${invalid ? "border-2 border-error" : "border-field-border"}`;

export const secondaryButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-night bg-white px-4 font-heading text-[13px] font-semibold text-night hover:bg-field disabled:opacity-60";

export const linkButton =
  "min-h-11 self-start text-left text-[13px] font-semibold text-night underline hover:text-coral-dark disabled:opacity-60";

export const smallButton =
  "inline-flex min-h-11 items-center rounded-full border border-night bg-white px-3.5 font-heading text-xs font-semibold text-night hover:bg-field";

export function Field({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
      <KeepTogether>{label}</KeepTogether>
      {children}
    </label>
  );
}

export function CodeField({ label, value, onChange, invalid }: { label: string; value: string; onChange: (v: string) => void; invalid: boolean }) {
  const ids = useContext(SignInIdsContext);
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
        aria-describedby={invalid ? ids.error : undefined}
        className={`h-14 w-full min-w-0 rounded-xl border bg-field px-3.5 font-heading text-[26px] font-semibold tracking-[.4em] text-ink ${invalid ? "border-2 border-error" : "border-field-border"}`}
      />
    </Field>
  );
}

export function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2.5 rounded-xl bg-field px-3 py-2.5 text-sm text-muted">
      <InfoIcon />
      <KeepTogether>{children}</KeepTogether>
    </p>
  );
}

/**
 * Which message group the sign-in screens read: the admin sign-in's, or the general
 * sign-in's (captains; slice 2.2.3). Both groups have the same keys.
 */
export type SignInTexts = "AdminLogin" | "SignIn";
export const SignInTextsContext = createContext<SignInTexts>("AdminLogin");

export function ErrorText({ error, detail }: { error: SignInErrorKey | null; detail: SignInError }) {
  // Same keys in both groups (SignInTexts).
  const t = useTranslations(`${useContext(SignInTextsContext)}.errors` as "AdminLogin.errors");
  const ids = useContext(SignInIdsContext);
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
    <p id={ids.error} role="alert" className="empty:hidden flex items-start gap-1.5 text-[13px] font-semibold text-error">
      {error ? (
        <>
          <AlertIcon />
          <KeepTogether>{t(error, { time, seconds, min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_BYTES })}</KeepTogether>
        </>
      ) : null}
    </p>
  );
}

export function Submit({ busy, children, className = "" }: { busy: boolean; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="submit"
      disabled={busy}
      aria-busy={busy}
      className={`h-[52px] min-w-40 shrink-0 rounded-full bg-coral px-6 font-heading text-[15px] font-semibold text-night hover:brightness-95 disabled:opacity-60 ${className}`}
    >
      <KeepTogether>{children}</KeepTogether>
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
export const CheckIcon = () => <Icon className="mt-0 size-4"><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>;
export const ClockIcon = () => <Icon className="mt-0 size-4"><circle cx="12" cy="12" r="9" /><path d="M12 7.5V12l3 2" /></Icon>;
export const ShieldIcon = () => <Icon><path d="M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6z" /><path d="M9 12l2 2 4-4" /></Icon>;
export const InfoIcon = () => <Icon className="text-night"><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5v.01" /></Icon>;
export const AlertIcon = () => <Icon><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.01" /></Icon>;
export const PhoneIcon = () => <Icon className="text-night"><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M11 18.5h2" /></Icon>;
export const CopyIcon = () => <Icon className="mt-0 size-4"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></Icon>;
export const DownloadIcon = () => <Icon className="mt-0 size-4"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></Icon>;
