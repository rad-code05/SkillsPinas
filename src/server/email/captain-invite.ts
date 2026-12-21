import { createTranslator } from "next-intl";
import ceb from "../../../messages/ceb.json";
import en from "../../../messages/en.json";
import tl from "../../../messages/tl.json";
import type { Locale } from "@/i18n/routing";

// Our own template function (decision 2026-12-17: no React Email). The email's
// language is the one the admin picked, not the admin's page language, so the
// messages are loaded here directly instead of from the request.
const MESSAGES = { en, tl, ceb } as const;

export type CaptainInviteEmailInput = {
  locale: Locale;
  fullName: string;
  barangay: string;
  city: string;
  code: string;
  /** Ends in `#code=…`: the code stays out of server logs (decision 2026-12-17). */
  joinUrl: string;
  expiresAt: Date;
};

export type RenderedEmail = { subject: string; html: string; text: string };

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escapes text for HTML content and double-quoted attributes. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/** Only https (or http on localhost) links go into an href. */
export function safeHref(url: string): string {
  const parsed = new URL(url);
  const local = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(local && parsed.protocol === "http:")) throw new Error("unsafe link in email");
  return parsed.href;
}

export function captainInviteEmail(input: CaptainInviteEmailInput): RenderedEmail {
  const t = createTranslator({ locale: input.locale, messages: MESSAGES[input.locale], namespace: "CaptainInviteEmail" });
  const date = new Intl.DateTimeFormat(`${input.locale}-PH`, { dateStyle: "long", timeZone: "Asia/Manila" }).format(input.expiresAt);
  const href = safeHref(input.joinUrl);

  const lines = {
    subject: t("subject", { barangay: input.barangay }),
    greeting: t("greeting", { name: input.fullName }),
    invited: t("invited", { barangay: input.barangay, city: input.city }),
    codeLabel: t("codeLabel"),
    until: t("until", { date }),
    button: t("button"),
    fallback: t("fallback"),
    steps: t("steps"),
    keepPrivate: t("keepPrivate"),
    ignore: t("ignore"),
    footer: t("footer"),
  };

  const text = [
    lines.greeting,
    "",
    lines.invited,
    "",
    `${lines.codeLabel}: ${input.code}`,
    lines.until,
    "",
    `${lines.button}: ${href}`,
    "",
    lines.steps,
    "",
    lines.keepPrivate,
    lines.ignore,
    "",
    "--",
    lines.footer,
  ].join("\n");

  const e = escapeHtml;
  const p = (s: string, extra = "") => `<p style="margin:0 0 16px;${extra}">${e(s)}</p>`;
  const html = `<!doctype html>
<html lang="${e(input.locale)}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(lines.subject)}</title></head>
<body style="margin:0;padding:0;background:#F6F8F7;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F8F7;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #D7E0E2;border-radius:20px;">
<tr><td style="background:#0B2B36;border-radius:20px 20px 0 0;padding:18px 24px;font:600 21px Poppins,Arial,sans-serif;color:#FFFFFF;">skillspinas<span style="color:#FF7A59;">.</span></td></tr>
<tr><td style="padding:24px;font:400 15px/1.5 Inter,Arial,sans-serif;color:#0E1A1F;">
${p(lines.greeting)}
${p(lines.invited)}
<p style="margin:0 0 4px;font:500 11px Poppins,Arial,sans-serif;letter-spacing:.24em;text-transform:uppercase;color:#4F5D63;">${e(lines.codeLabel)}</p>
<p style="margin:0 0 8px;font:600 26px/1.2 'Courier New',monospace;letter-spacing:.12em;color:#0B2B36;">${e(input.code)}</p>
${p(lines.until, "color:#4F5D63;")}
<p style="margin:0 0 16px;"><a href="${e(href)}" style="display:inline-block;background:#FF7A59;color:#0B2B36;border-radius:999px;padding:14px 24px;font:600 14px Poppins,Arial,sans-serif;text-decoration:none;">${e(lines.button)}</a></p>
<p style="margin:0 0 16px;font-size:13px;color:#4F5D63;">${e(lines.fallback)}<br><a href="${e(href)}" style="color:#0B2B36;word-break:break-all;">${e(href)}</a></p>
${p(lines.steps)}
${p(lines.keepPrivate, "font-size:13px;color:#4F5D63;")}
${p(lines.ignore, "font-size:13px;color:#4F5D63;margin:0;")}
</td></tr>
<tr><td style="border-top:1px solid #D7E0E2;padding:14px 24px;font:400 12px Inter,Arial,sans-serif;color:#4F5D63;">${e(lines.footer)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  return { subject: lines.subject, html, text };
}
