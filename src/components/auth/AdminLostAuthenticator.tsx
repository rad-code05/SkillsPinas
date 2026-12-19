"use client";

import { useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import type { SignInErrorKey } from "./sign-in-errors";
import { ClockIcon, ErrorText, KeepTogether, SignInFrame, useSignInIds } from "./sign-in-ui";

// "Lost my authenticator" on the admin recovery page, as drawn on the canvas
// (Recover, admin variant, second tab): choose a way back in, then what to do.
// Guidance only: no Clerk call. Admins can't reset their own 2-step login; another
// admin does it in the Clerk dashboard (docs/runbooks/admin-2fa-reset.md).

const FLOW = ["how", "done"] as const;
type Step = (typeof FLOW)[number];
type Way = "backup" | "admin";
const WAYS: Way[] = ["backup", "admin"];

export function AdminLostAuthenticator({
  tabs,
  loginQuery,
  logo,
}: {
  tabs: React.ReactNode;
  loginQuery: Record<string, string>;
  /** `<SignInLogo />` from the server page. */
  logo: React.ReactNode;
}) {
  const t = useTranslations("AdminRecover");
  const tl = useTranslations("AdminRecover.lost");
  const tLogin = useTranslations("AdminLogin");
  const ids = useSignInIds();
  const titleRef = useRef<HTMLHeadingElement>(null);

  const [step, setStep] = useState<Step>("how");
  const [way, setWay] = useState<Way | null>(null);
  const [error, setError] = useState<SignInErrorKey | null>(null);
  // A new step: focus its title so screen readers announce it. Not on the first render.
  const firstRender = useRef(true);

  // With Cache Components, Next keeps a page it navigates away from alive but
  // hidden (React <Activity>), state included: start fresh when the admin comes back.
  useLayoutEffect(
    () => () => {
      // Shown again later: don't move focus to the title then, only on a new step.
      firstRender.current = true;
      setStep("how");
      setWay(null);
      setError(null);
    },
    [],
  );

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    titleRef.current?.focus();
  }, [step]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!way) return setError("chooseWay");
    setError(null);
    setStep("done");
  };

  const chooseAgain = () => {
    setWay(null);
    setStep("how");
  };

  const current = FLOW.indexOf(step);
  const screen = step === "how" ? "how" : way === "admin" ? "admin" : "backup";
  const lead = screen === "backup" ? tl("backup.lead", { button: tLogin("totp.useBackup") }) : tl(`${screen}.lead`);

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
      steps={FLOW.map((id) => ({ id, label: tl(`steps.${id}`) }))}
      current={current}
      rule={t("rule")}
      stepOf={tLogin("stepOf", { current: current + 1, total: FLOW.length })}
      title={tl(`${screen}.title`)}
      titleRef={titleRef}
      lead={lead}
    >
      {step === "how" ? (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2" aria-describedby={error ? ids.error : undefined}>
            <legend className="sr-only">{tl("how.legend")}</legend>
            {WAYS.map((id) => (
              <label
                key={id}
                className={`flex cursor-pointer items-start gap-3 rounded-[14px] border bg-white px-3.5 py-3 has-[:checked]:border-night has-[:checked]:shadow-[inset_0_0_0_1px_var(--color-night)] ${error ? "border-error" : "border-field-border"}`}
              >
                <input
                  type="radio"
                  name="way"
                  value={id}
                  checked={way === id}
                  aria-describedby={error ? ids.error : undefined}
                  onChange={() => {
                    setWay(id);
                    setError(null);
                  }}
                  className="mt-1 size-4 shrink-0 accent-night"
                />
                <span className="flex flex-col gap-0.5 text-[13px] text-muted">
                  <span className="font-heading text-sm font-semibold text-ink">{tl(`how.${id}.label`)}</span>
                  <KeepTogether>{tl(`how.${id}.hint`)}</KeepTogether>
                </span>
              </label>
            ))}
          </fieldset>
          <ErrorText error={error} detail={{ key: error ?? "generic" }} />
          <button type="submit" className="h-[52px] rounded-full bg-coral px-6 font-heading text-[15px] font-semibold text-night hover:brightness-95">
            {tl("how.submit")}
          </button>
          <p className="text-sm">
            <Link
              href={{ pathname: "/admin/login", query: loginQuery }}
              className="inline-flex min-h-11 items-center font-semibold text-night underline hover:text-coral-dark"
            >
              {t("backToLogin")}
            </Link>
          </p>
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          {way === "admin" ? (
            <p className="inline-flex items-center gap-2 self-start rounded-full border border-sun-light-bg bg-[#FFF1D6] px-3.5 py-2 font-heading text-[13px] font-semibold text-ink">
              <ClockIcon />
              {tl("admin.chip")}
            </p>
          ) : null}
          <Link
            href={{ pathname: "/admin/login", query: loginQuery }}
            className="flex h-[52px] items-center justify-center rounded-full bg-coral px-6 font-heading text-[15px] font-semibold text-night hover:brightness-95"
          >
            {tl("go")}
          </Link>
          <button type="button" onClick={chooseAgain} className="min-h-11 self-start text-left text-sm font-semibold text-night underline hover:text-coral-dark">
            {tl("again")}
          </button>
        </div>
      )}
    </SignInFrame>
  );
}
