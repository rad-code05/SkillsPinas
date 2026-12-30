import { createTranslator } from "next-intl";
import ceb from "../../../messages/ceb.json";
import en from "../../../messages/en.json";
import tl from "../../../messages/tl.json";
import type { Locale } from "@/i18n/routing";
import { PROOF_KINDS, type ProofKind } from "@/lib/proof-files";
import { RETURN_REASONS, RETURN_REASON_KEY, type ReturnReason } from "@/lib/return-reasons";
import { escapeHtml, safeHref, type RenderedEmail } from "./captain-invite";

// "Your application was returned" to the captain (story 2.3, slice 2.3.3), in the
// language of their invite: the reasons and the documents to send again, and a sign-in
// link. Never the admin's note (free text that may hold personal details; decision
// 2026-12-30): the captain reads it on My application after signing in.
const MESSAGES = { en, tl, ceb } as const;

export type CaptainReturnedEmailInput = {
  locale: Locale;
  fullName: string;
  barangay: string;
  city: string;
  reasons: readonly ReturnReason[];
  documents: readonly ProofKind[];
  /** Whether the admin left a note: the email says to sign in and read it (never the note itself). */
  hasNote: boolean;
  /** The general sign-in page in the captain's language. */
  signInUrl: string;
};

export function captainReturnedEmail(input: CaptainReturnedEmailInput): RenderedEmail {
  const t = createTranslator({ locale: input.locale, messages: MESSAGES[input.locale], namespace: "CaptainReturnedEmail" });
  const href = safeHref(input.signInUrl);
  // A fixed order, whatever order they came in.
  const reasons = RETURN_REASONS.filter((r) => input.reasons.includes(r)).map((r) => t(`reasons.${RETURN_REASON_KEY[r]}`));
  const documents = PROOF_KINDS.filter((k) => input.documents.includes(k)).map((k) => t(`documents.${k}`));
  const lines = {
    subject: t("subject", { barangay: input.barangay }),
    greeting: t("greeting", { name: input.fullName }),
    returned: t("returned", { barangay: input.barangay, city: input.city }),
    reasonsTitle: t("reasonsTitle"),
    documentsTitle: t("documentsTitle"),
    next: input.hasNote ? t("next") : t("nextNoNote"),
    button: t("button"),
    fallback: t("fallback"),
    footer: t("footer"),
  };

  const bullets = (items: string[]) => items.map((item) => `- ${item}`);
  const text = [
    lines.greeting,
    "",
    lines.returned,
    "",
    lines.reasonsTitle,
    ...bullets(reasons),
    "",
    lines.documentsTitle,
    ...bullets(documents),
    "",
    lines.next,
    "",
    `${lines.button}: ${href}`,
    "",
    "--",
    lines.footer,
  ].join("\n");

  const e = escapeHtml;
  const list = (items: string[]) =>
    `<ul style="margin:0 0 16px;padding-left:20px;">${items.map((item) => `<li style="margin:0 0 4px;">${e(item)}</li>`).join("")}</ul>`;
  const html = `<!doctype html>
<html lang="${e(input.locale)}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(lines.subject)}</title></head>
<body style="margin:0;padding:0;background:#F6F8F7;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F8F7;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #D7E0E2;border-radius:20px;">
<tr><td style="background:#0B2B36;border-radius:20px 20px 0 0;padding:18px 24px;font:600 21px Poppins,Arial,sans-serif;color:#FFFFFF;">skillspinas<span style="color:#FF7A59;">.</span></td></tr>
<tr><td style="padding:24px;font:400 15px/1.5 Inter,Arial,sans-serif;color:#0E1A1F;">
<p style="margin:0 0 16px;">${e(lines.greeting)}</p>
<p style="margin:0 0 16px;">${e(lines.returned)}</p>
<p style="margin:0 0 6px;font-weight:600;">${e(lines.reasonsTitle)}</p>
${list(reasons)}
<p style="margin:0 0 6px;font-weight:600;">${e(lines.documentsTitle)}</p>
${list(documents)}
<p style="margin:0 0 16px;">${e(lines.next)}</p>
<p style="margin:0 0 16px;"><a href="${e(href)}" style="display:inline-block;background:#FF7A59;color:#0B2B36;border-radius:999px;padding:14px 24px;font:600 14px Poppins,Arial,sans-serif;text-decoration:none;">${e(lines.button)}</a></p>
<p style="margin:0;font-size:13px;color:#4F5D63;">${e(lines.fallback)}<br><a href="${e(href)}" style="color:#0B2B36;word-break:break-all;">${e(href)}</a></p>
</td></tr>
<tr><td style="border-top:1px solid #D7E0E2;padding:14px 24px;font:400 12px Inter,Arial,sans-serif;color:#4F5D63;">${e(lines.footer)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  return { subject: lines.subject, html, text };
}
