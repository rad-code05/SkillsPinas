"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useId, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { sendInviteAction, type InviteFormState } from "@/app/[locale]/admin/(console)/invites/actions";
import { Link, useRouter } from "@/i18n/navigation";
import { LOCALE_NAMES, routing, type Locale } from "@/i18n/routing";
import { useApplyLater } from "./use-apply-later";
import type { InviteBarangay, InviteField, InviteProvince, InviteResult } from "@/server/admin/invites";
import { matchBarangays } from "./barangay-match";
import { TestChip } from "./TestChip";

// Canvas AdminInvites (phase=2), the "New invite" card. The server decides
// everything (zod, database rules); this only collects the fields, filters the
// barangay picker and shows the answer. Fields are controlled and the form is
// submitted by hand, so an error never clears what the admin typed. method="post"
// and no `name` on the text fields: a click before React loads must never put
// the captain's name or email in a URL (and so in server logs or history).

const INITIAL: InviteFormState = { seq: 0, result: null };

const fieldClass = (bad: boolean) =>
  `h-12 rounded-xl bg-field px-3 text-[15px] font-normal text-ink ${bad ? "border-2 border-error" : "border border-field-border"}`;

export function InviteForm({
  barangays,
  provinces,
  province,
  listPage = 1,
}: {
  barangays: InviteBarangay[];
  provinces: InviteProvince[];
  province: InviteProvince;
  /** The sent-invites page shown beside the form: kept when the province changes. */
  listPage?: number;
}) {
  const t = useTranslations("AdminInvites");
  const router = useRouter();
  const ids = { error: useId(), note: useId(), picker: useId(), language: useId() };
  const [state, formAction, pending] = useActionState(sendInviteAction, INITIAL);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [query, setQuery] = useState("");
  const [barangayId, setBarangayId] = useState<string | null>(null);
  const [language, setLanguage] = useState<Locale>("en");

  // The province is in the URL (`?province=`): the server sends that province's
  // barangays. The name, email and language typed so far stay; the barangay pick
  // belonged to the old province, so it goes.
  const [provinceCode, setProvinceCode] = useState(province.code);
  const [seenProvince, setSeenProvince] = useState(province.code);
  if (province.code !== seenProvince) {
    setSeenProvince(province.code);
    setProvinceCode(province.code);
    // Again here, not only on the change: a pick made in the old list while the new
    // one loaded would otherwise survive, unseen, and send the invite to the old province.
    setQuery("");
    setBarangayId(null);
  }
  // The new province loads 400 ms after the last change (slice 2.3.0): arrowing through
  // the closed select makes one navigation, not one per key. Waiting counts as loading.
  const [loadingProvince, startProvince] = useTransition();
  const [waitingProvince, setWaitingProvince] = useState(false);
  const later = useApplyLater();
  const busyProvince = waitingProvince || loadingProvince;
  function chooseProvince(code: string) {
    setProvinceCode(code);
    setQuery("");
    setBarangayId(null);
    dismiss();
    setWaitingProvince(true);
    const query = listPage > 1 ? { province: code, page: String(listPage) } : { province: code };
    later.schedule(() => {
      setWaitingProvince(false);
      startProvince(() => router.replace({ pathname: "/admin/invites", query }, { scroll: false }));
    });
  }

  // After a saved invite, clear the form (once per answer; a React "adjust state
  // while rendering" pattern rather than an effect).
  const [handledSeq, setHandledSeq] = useState(0);
  if (state.seq !== handledSeq) {
    setHandledSeq(state.seq);
    if (state.result?.kind === "sent" || state.result?.kind === "not-sent") {
      setFullName("");
      setEmail("");
      setQuery("");
      setBarangayId(null);
    }
  }

  // Any change after an answer dismisses its error line and red border: the admin
  // is fixing it, and a stale "enter a valid email" next to a valid one misleads.
  const [dismissedSeq, setDismissedSeq] = useState(0);
  const dismiss = () => setDismissedSeq(state.seq);

  const result = state.result;
  const live = result && dismissedSeq !== state.seq ? result : null;
  const badField = fieldOf(live);
  const errorText = live ? errorMessage(t, live) : null;
  const { shown, more } = matchBarangays(barangays, query, barangayId);
  // An example from the chosen province (a real place when there is one).
  const placeholderExample = (barangays.find((b) => !b.isTest) ?? barangays[0])?.name;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData();
    data.set("fullName", fullName);
    data.set("email", email);
    data.set("barangayId", barangayId ?? "");
    data.set("language", language);
    startTransition(() => formAction(data));
  }

  const describedBy = (field: InviteField) => (badField === field && errorText ? ids.error : undefined);

  return (
    <form method="post" onSubmit={submit} noValidate className="flex flex-col gap-3" aria-busy={pending}>
      <p className="flex items-start gap-2.5 rounded-xl bg-[#FFF1D6] px-3 py-2.5 text-[13px] text-ink">
        <PhoneIcon />
        <span>{t("callFirst")}</span>
      </p>

      <label className="flex flex-col gap-1 text-xs font-semibold">
        {t("nameLabel")}
        <input
          value={fullName}
          onChange={(e) => {
            setFullName(e.target.value);
            dismiss();
          }}
          autoComplete="off"
          maxLength={120}
          aria-invalid={badField === "fullName" || undefined}
          aria-describedby={describedBy("fullName")}
          className={fieldClass(badField === "fullName")}
        />
      </label>

      <label className="flex flex-col gap-1 text-xs font-semibold">
        {t("emailLabel")}
        <input
          type="email"
          inputMode="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            dismiss();
          }}
          autoComplete="off"
          maxLength={254}
          aria-invalid={badField === "email" || undefined}
          aria-describedby={describedBy("email")}
          className={fieldClass(badField === "email")}
        />
      </label>

      <label className="flex flex-col gap-1 text-xs font-semibold">
        {t("provinceLabel")}
        <select
          value={provinceCode}
          onChange={(e) => chooseProvince(e.currentTarget.value)}
          className="h-12 rounded-xl border border-field-border bg-surface px-3 text-[15px] font-normal text-ink"
        >
          {provinces.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-xs font-semibold">
        {t("barangayLabel", { province: province.name })}
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setBarangayId(null);
            dismiss();
          }}
          placeholder={placeholderExample ? t("barangayPlaceholder", { example: placeholderExample }) : t("barangayPlaceholderPlain")}
          disabled={busyProvince}
          autoComplete="off"
          aria-controls={ids.picker}
          aria-invalid={badField === "barangayId" || undefined}
          aria-describedby={[describedBy("barangayId"), ids.note].filter(Boolean).join(" ")}
          className={fieldClass(badField === "barangayId")}
        />
      </label>
      {/* aria-busy alone isn't announced: say when the new province's list is in
          (empty while it loads, so the same text is read again after each change). */}
      <p role="status" className="sr-only">
        {busyProvince ? "" : t("pickerShowing", { province: province.name })}
      </p>
      <div
        id={ids.picker}
        role="radiogroup"
        aria-label={t("barangayLabel", { province: province.name })}
        aria-busy={busyProvince || undefined}
        // The old province's rows can't be picked while the new ones load.
        inert={busyProvince}
        className={`flex flex-col overflow-hidden rounded-xl border border-border ${busyProvince ? "opacity-60" : ""}`}
      >
        {shown.length === 0 ? (
          <p className="px-3 py-2.5 text-[13px] text-muted [overflow-wrap:anywhere]">{t("noMatches", { term: query.trim() })}</p>
        ) : (
          shown.map((b, i) => {
            const on = b.id === barangayId;
            return (
              <label
                key={b.id}
                className={`flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-x-2 px-3 py-1.5 text-[13px] font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-4 max-[400px]:flex-col max-[400px]:items-start max-[400px]:justify-center ${
                  i > 0 ? "border-t border-[#E9EEEF]" : ""
                } ${on ? "bg-night text-white has-[:focus-visible]:outline-white" : "bg-surface text-ink has-[:focus-visible]:outline-night"}`}
              >
                <input
                  type="radio"
                  name="barangayPick"
                  value={b.id}
                  checked={on}
                  // The search stays as typed: rewriting it would shrink the list
                  // while a keyboard user moves through it with the arrow keys.
                  onChange={() => {
                    setBarangayId(b.id);
                    dismiss();
                  }}
                  className="sr-only"
                />
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{b.name}</span>
                  {b.isTest && <TestChip label={t("testLabel")} />}
                </span>
                <span className={`text-xs ${on ? "text-mist" : "text-muted"}`}>
                  {b.city} · {t(`state.${b.state}`)}
                </span>
              </label>
            );
          })
        )}
      </div>
      <p id={ids.note} className="text-xs text-muted">
        {more > 0 && <>{t("moreMatches", { count: more })} </>}
        {t("barangayNote")}
      </p>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 font-heading text-[11px] font-medium uppercase tracking-[.24em] text-muted">{t("languageLabel")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {routing.locales.map((l) => {
            const on = l === language;
            return (
              <label
                key={l}
                className={`inline-flex h-11 cursor-pointer items-center rounded-full border px-3.5 font-heading text-xs font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-night ${
                  on ? "border-night bg-night text-white" : "border-field-border bg-surface text-night"
                }`}
              >
                <input type="radio" name="languagePick" value={l} checked={on} onChange={() => {
                    setLanguage(l);
                    dismiss();
                  }} className="sr-only" />
                <span lang={l}>{LOCALE_NAMES[l].name}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {errorText && (
        <p id={ids.error} role="alert" className="text-[13px] font-semibold text-error">
          {errorText}
        </p>
      )}

      <button
        type="submit"
        disabled={pending || busyProvince}
        className="h-[50px] rounded-full bg-coral font-heading text-sm font-semibold text-night hover:bg-[#ff8f73] disabled:opacity-70"
      >
        {pending ? t("sending") : t("send")}
      </button>

      {/* Always in the page (hidden only visually when empty), so screen readers announce it when it fills. */}
      <div role="status" className={result?.kind === "sent" ? "" : "sr-only"}>
        {result?.kind === "sent" && (
          <p className="rounded-xl border border-night bg-field px-3 py-2.5 text-[13px] [overflow-wrap:anywhere]">
            {t.rich("sent", { email: result.email, language: LOCALE_NAMES[result.language].name, join: joinLink })}
          </p>
        )}
      </div>
    </form>
  );
}

function fieldOf(result: InviteResult | null): InviteField | null {
  if (!result) return null;
  if (result.kind === "invalid") return result.field;
  if (result.kind === "has-captain" || result.kind === "open-invite" || result.kind === "open-application") return "barangayId";
  return null;
}

/** "The join page" in the success message (canvas AdminInvites; slice 2.2.0), in the admin's language. */
const joinLink = (chunks: ReactNode) => (
  <Link href="/join" className="underline underline-offset-2 hover:text-coral-dark">
    {chunks}
  </Link>
);

/** "Sent invites" in a message is a link to the list on the same page (slice 2.1.1). */
const listLink = (chunks: ReactNode) => (
  <a href="#sent-invites" className="underline underline-offset-2 hover:text-coral-dark">
    {chunks}
  </a>
);

function errorMessage(t: ReturnType<typeof useTranslations<"AdminInvites">>, result: InviteResult): ReactNode {
  switch (result.kind) {
    case "invalid":
      return t(`error.${result.field}`);
    case "has-captain":
      return t("error.hasCaptain", { barangay: result.barangay });
    case "open-invite":
      return t.rich("error.openInvite", { barangay: result.barangay, link: listLink });
    case "open-application":
      return t("error.openApplication", { barangay: result.barangay });
    case "not-sent":
      return t.rich("notSent", { email: result.email, link: listLink });
    case "rate-limited":
      return t("error.rateLimited");
    case "failed":
      return t("error.failed");
    case "sent":
      return null;
  }
}

function PhoneIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-px flex-none text-night">
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
    </svg>
  );
}
