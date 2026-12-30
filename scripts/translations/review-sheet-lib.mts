// Builds the translation review sheet: every user-facing text side by side in
// English, Tagalog and Bisaya, grouped by screen in the order the demo shows them.
// Pure (no file access) so it can be unit-tested; review-sheet.mts does the I/O.

export type Messages = { [key: string]: string | Messages };

/** A screen of the sheet. A key goes to the section with its longest matching prefix. */
export type Section = { title: string; prefixes: string[] };

/**
 * Screens in the order the 29 January demo shows them. A prefix matches a whole key
 * or the start of a key path ("AdminLogin.setup" matches "AdminLogin.setup.title",
 * not "AdminLogin.setupX"). Later slices add their screens here; a key that no
 * section takes makes the build fail.
 */
export const SECTIONS: Section[] = [
  { title: "1. Admin login", prefixes: ["AdminLogin"] },
  {
    title: "2. Admin login: first sign-in (authenticator set-up, backup codes)",
    prefixes: ["AdminLogin.setup", "AdminLogin.backup", "AdminLogin.authenticatorSetUp", "TwoStepSetup"],
  },
  { title: "3. Password reset", prefixes: ["AdminRecover"] },
  { title: "4. Lost authenticator", prefixes: ["AdminRecover.tabs", "AdminRecover.lost"] },
  { title: "5. Console home and the admin bar", prefixes: ["AdminConsole", "AdminBar", "AdminError"] },
  { title: "6. Barangays", prefixes: ["AdminBarangays", "Pager"] },
  { title: "7. Invites: new invite, sent invites, Resend and Revoke", prefixes: ["AdminInvites"] },
  { title: "8. Captain invite email", prefixes: ["CaptainInviteEmail"] },
  { title: "9. Captain join: invite code", prefixes: ["JoinCaptain"] },
  {
    title: "10. Captain join: password, authenticator, backup codes (shared set-up texts on screen 2)",
    prefixes: ["JoinCaptain.password", "JoinCaptain.authenticator", "JoinCaptain.backup", "JoinCaptain.error.taken", "JoinCaptain.error.exists"],
  },
  {
    title: "11. Captain join: documents, attestation and Sent for checking",
    prefixes: ["JoinCaptain.documents", "JoinCaptain.sent", "JoinCaptain.allDone"],
  },
  { title: "12. Admin email: new application to check", prefixes: ["AdminApplicationEmail"] },
  { title: "13. Captain join when already signed in (finish setting up, another account)", prefixes: ["JoinCaptain.finishSetup", "JoinCaptain.otherAccount"] },
  { title: "14. Sign-in page (captains: sign in later, link the invite)", prefixes: ["SignIn"] },
  { title: "15. Captain password reset (Forgot? on the sign-in page)", prefixes: ["SignInRecover"] },
  { title: "16. Captain lost authenticator", prefixes: ["SignInRecover.tabs", "SignInRecover.lost"] },
  { title: "17. My application (unfinished, sent for checking)", prefixes: ["CaptainApplication"] },
  { title: "18. Admin: a barangay's application (documents opened through the server)", prefixes: ["AdminApplication"] },
  { title: "19. Admin: activate a barangay (DILG tick and date, the record)", prefixes: ["AdminApplication.activate", "AdminApplication.record"] },
  { title: "20. Captain email: barangay activated", prefixes: ["CaptainActivatedEmail"] },
  { title: "21. My application: activated", prefixes: ["CaptainApplication.activated", "CaptainApplication.bar.captainLabel"] },
  { title: "22. Admin: return with reasons, the return record, send the email again", prefixes: ["AdminApplication.returnForm", "AdminApplication.returnRecord", "AdminApplication.resent", "AdminApplication.emailAgain"] },
  { title: "23. Captain email: application returned", prefixes: ["CaptainReturnedEmail"] },
  {
    title: "24. My application: returned (what to fix, the named documents, send again)",
    prefixes: [
      "CaptainApplication.returned",
      "JoinCaptain.documents.named",
      "JoinCaptain.documents.sentFile",
      "JoinCaptain.documents.uploadNew",
      "JoinCaptain.documents.sendAgain",
      "JoinCaptain.documents.fileRulesReturned",
      "JoinCaptain.documents.sendErrors.notReplaced",
    ],
  },
  { title: "25. Shared: page titles, header, home, footer, page not found", prefixes: ["Metadata", "Header", "Home", "Footer", "NotFound"] },
];

export type Row = { key: string; en: string; tl: string; ceb: string };

/** Flattens nested messages into dotted keys, in file order; only strings and plain objects. */
export function flatten(messages: Messages, prefix = ""): [string, string][] {
  return Object.entries(messages).flatMap(([k, v]): [string, string][] => {
    const key = prefix + k;
    if (!/^\w+$/.test(k)) throw new Error(`key ${key}: use letters, digits and _ only`);
    if (typeof v === "string") return [[key, v]];
    if (v === null || typeof v !== "object" || Array.isArray(v)) throw new Error(`key ${key}: not a text or a group`);
    return flatten(v, `${key}.`);
  });
}

/** Reads messages/<lang>.json (from the repo root). */
export function readMessages(lang: "en" | "tl" | "ceb", read: (path: string) => string): Messages {
  return JSON.parse(read(`messages/${lang}.json`)) as Messages;
}

function matches(key: string, prefix: string): boolean {
  return key === prefix || key.startsWith(`${prefix}.`);
}

/** Groups the rows by section; throws on a key no section takes or a language gap. */
export function buildSheet(en: Messages, tl: Messages, ceb: Messages, sections: Section[] = SECTIONS): { title: string; rows: Row[] }[] {
  const tlMap = new Map(flatten(tl));
  const cebMap = new Map(flatten(ceb));
  const enKeys = flatten(en);
  const enSet = new Set(enKeys.map(([k]) => k));
  const problems: string[] = [];
  const prefixes = sections.flatMap((s) => s.prefixes);
  for (const p of new Set(prefixes)) if (prefixes.indexOf(p) !== prefixes.lastIndexOf(p)) problems.push(`prefix ${p} is in two sections`);
  for (const [lang, map] of [["tl", tlMap], ["ceb", cebMap]] as const) {
    for (const k of enSet) if (!map.has(k)) problems.push(`${lang} lacks ${k}`);
    for (const k of map.keys()) if (!enSet.has(k)) problems.push(`${lang} has ${k}, which en lacks`);
  }
  const grouped = sections.map((s) => ({ title: s.title, rows: [] as Row[] }));
  for (const [key, text] of enKeys) {
    let i = -1;
    let best = -1;
    sections.forEach((s, n) => {
      for (const p of s.prefixes) if (matches(key, p) && p.length > best) [i, best] = [n, p.length];
    });
    if (i < 0) {
      problems.push(`no section for ${key}: add its screen to SECTIONS`);
      continue;
    }
    grouped[i].rows.push({ key, en: text, tl: tlMap.get(key) ?? "", ceb: cebMap.get(key) ?? "" });
  }
  if (problems.length) throw new Error(problems.join("\n"));
  return grouped;
}

/** U+2011: missing from our Inter/Poppins subsets, drawn from a fallback font. */
const NB_HYPHEN = "\u2011";

/** One table cell: HTML and Markdown characters shown as typed, line breaks as <br>. */
export function cell(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/[\\`*_[\]|]/g, (c) => `\\${c}`)
    .replace(/\r?\n/g, "<br>");
}

/** The sheet as Markdown. */
export function toMarkdown(grouped: { title: string; rows: Row[] }[]): string {
  const total = grouped.reduce((n, g) => n + g.rows.length, 0);
  const out = [
    "# Translation review sheet",
    "",
    "Generated by `npm run translations:sheet` from `messages/*.json`: do not edit by hand, rebuild it after a slice changes any text.",
    `${total} texts. Write corrections in the last column of the review copy, not here.`,
    "",
    "- `{name}` is filled in by the app: keep it, in any position.",
    "- `{count, plural, one {...} other {...}}`: translate only the words inside the inner braces.",
    "- `<b>...</b>`, `<link>...</link>`, `<lost>...</lost>`: keep the tags around the matching words.",
    "- A key marked **same** is identical in all three languages, **tl = en** or **ceb = en** only in that one: check that this is right.",
    "- A key marked **nb-hyphen** holds a non-breaking hyphen, which our fonts lack (docs/gotchas.md): it is replaced by a plain one in a later slice; write plain hyphens in corrections.",
  ];
  for (const g of grouped) {
    out.push("", `## ${g.title}`, "", "| Key | English | Tagalog | Bisaya | Corrections |", "|---|---|---|---|---|");
    for (const r of g.rows) {
      const same =
        r.en === r.tl && r.en === r.ceb ? " **same**" : r.en === r.tl ? " **tl = en**" : r.en === r.ceb ? " **ceb = en**" : "";
      const nb = [r.en, r.tl, r.ceb].some((t) => t.includes(NB_HYPHEN)) ? " **nb-hyphen**" : "";
      out.push(`| \`${r.key}\`${same}${nb} | ${cell(r.en)} | ${cell(r.tl)} | ${cell(r.ceb)} |  |`);
    }
  }
  return out.join("\n") + "\n";
}
