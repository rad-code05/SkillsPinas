import { z } from "zod";
import type { Locale } from "@/i18n/routing";
import { toSearchName } from "@/lib/search-name";
import type { Db } from "@/server/db/supabase";
import { captainInviteEmail } from "@/server/email/captain-invite";
import type { EmailSender } from "@/server/email/types";

// Captain invites (story 2.1, slices 2.1.0 and 2.1.1). The database owns the rules
// (admin only, one open invite per barangay, no invite where a captain exists,
// codes made and hashed there, who did what and when, 20 sends per admin per
// hour); this service checks input at the boundary, sends the email and turns
// every outcome into a result the page can show.
// Logs carry codes and ids only: never names, emails or invite codes.

export const LANGUAGES = ["en", "tl", "ceb"] as const satisfies readonly Locale[];

/** What the picker shows next to each barangay (public.admin_invite_barangays). */
export type BarangayInviteState = "no_captain" | "has_captain" | "application_open" | "invite_sent" | "invite_not_sent";
export type InviteBarangay = { id: string; name: string; city: string; state: BarangayInviteState; isTest: boolean; search: string };

const NO_CONTROL_CHARS = /^[^\p{Cc}]*$/u;

/** The form, as the browser sends it. Field order = the order errors are reported in. */
export const inviteInput = z.object({
  fullName: z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, " "))
    .pipe(z.string().min(2).max(120).regex(NO_CONTROL_CHARS)),
  email: z
    .string()
    .transform((s) => s.trim().toLowerCase())
    .pipe(z.email().max(254)),
  barangayId: z.uuid(),
  language: z.enum(LANGUAGES),
});

export type InviteField = keyof z.infer<typeof inviteInput>;

export type InviteResult =
  | { kind: "sent"; email: string; language: Locale }
  /** Saved, but the email didn't go out: the invite stays Not sent. */
  | { kind: "not-sent"; email: string }
  | { kind: "invalid"; field: InviteField }
  | { kind: "has-captain"; barangay: string }
  | { kind: "open-invite"; barangay: string }
  /** A captain has started joining for it (an open application). */
  | { kind: "open-application"; barangay: string }
  /** More than 20 invites or resends by this admin in the last hour. */
  | { kind: "rate-limited" }
  | { kind: "failed" };

type DbError = { code?: string; hint?: string | null } | null;

/** Where invites are stored: Supabase as the signed-in admin in the app, a fake in tests. */
export interface InviteStore {
  barangay(id: string): Promise<{ data: unknown; error: DbError }>;
  create(args: { barangayId: string; fullName: string; email: string; language: Locale }): Promise<{ data: unknown; error: DbError }>;
  /** Marks one send (its send id, not the invite id) as delivered. */
  markSent(sendId: string): Promise<{ error: DbError }>;
  pickerRows(provinceCode: string): Promise<{ data: unknown; error: DbError }>;
  provinces(): Promise<{ data: unknown; error: DbError }>;
  resend(inviteId: string): Promise<{ data: unknown; error: DbError }>;
  revoke(inviteId: string): Promise<{ error: DbError }>;
  list(page: number): Promise<{ data: unknown; error: DbError }>;
}

export function supabaseInviteStore(db: Db): InviteStore {
  return {
    barangay: async (id) => db.from("barangays").select("name, cities(name)").eq("id", id).maybeSingle(),
    create: async (a) =>
      db.rpc("admin_create_captain_invite", {
        p_barangay_id: a.barangayId,
        p_full_name: a.fullName,
        p_email: a.email,
        p_language: a.language,
      }),
    markSent: async (sendId) => db.rpc("admin_mark_captain_invite_sent", { p_send_id: sendId }),
    pickerRows: async (provinceCode) => db.rpc("admin_invite_barangays", { p_province_code: provinceCode }),
    // Each province with at most one of its real (not test) cities: enough to tell
    // a province with real places from one with test places only, in one query.
    provinces: async () =>
      db.from("provinces").select("psgc_code, name, cities(psgc_code)").eq("cities.is_test", false).limit(1, { referencedTable: "cities" }),
    resend: async (inviteId) => db.rpc("admin_resend_captain_invite", { p_invite_id: inviteId }),
    revoke: async (inviteId) => db.rpc("admin_revoke_captain_invite", { p_invite_id: inviteId }),
    list: async (page) => db.rpc("admin_list_captain_invites", { p_page: page }),
  };
}

const barangayRow = z.object({ name: z.string().min(1), cities: z.object({ name: z.string().min(1) }) });
const CODE = z.string().regex(/^[A-HJ-NP-Z2-9]{10}$/);
const createdRow = z.array(z.object({ invite_id: z.uuid(), send_id: z.uuid(), code: CODE, expires_at: z.string() })).length(1);
const resentRow = z
  .array(
    z.object({
      invite_id: z.uuid(),
      send_id: z.uuid(),
      code: CODE,
      expires_at: z.string(),
      full_name: z.string().min(1),
      email: z.string().min(1),
      language: z.enum(LANGUAGES),
      barangay_name: z.string().min(1),
      city_name: z.string().min(1),
    }),
  )
  .length(1);
const pickerRows = z.array(
  z.object({
    barangay_id: z.uuid(),
    barangay_name: z.string().min(1),
    city_name: z.string().min(1),
    state: z.enum(["no_captain", "has_captain", "application_open", "invite_sent", "invite_not_sent"]),
    is_test: z.boolean(),
  }),
);

/** Reads the form into the service's input; the first bad field comes back. */
export function parseInviteForm(form: Record<string, unknown>): { ok: true; data: z.infer<typeof inviteInput> } | { ok: false; field: InviteField } {
  const parsed = inviteInput.safeParse(form);
  if (parsed.success) return { ok: true, data: parsed.data };
  const order = Object.keys(inviteInput.shape) as InviteField[];
  const bad = new Set(parsed.error.issues.map((i) => i.path[0]));
  return { ok: false, field: order.find((f) => bad.has(f)) ?? "fullName" };
}

/** Where the invite email's link points: the join page with the code after `#`. */
export function joinUrl(baseUrl: string, language: Locale, code: string): string {
  return `${baseUrl}/${language}/join#code=${code}`;
}

export async function inviteCaptain(
  deps: { store: InviteStore; email: EmailSender; baseUrl: string },
  form: Record<string, unknown>,
): Promise<InviteResult> {
  const input = parseInviteForm(form);
  if (!input.ok) return { kind: "invalid", field: input.field };
  const { fullName, email, barangayId, language } = input.data;

  const place = await call("barangay", () => deps.store.barangay(barangayId));
  if (place === null) return { kind: "failed" };
  if (place.error) return log("barangay", place.error.code ?? "unknown");
  if (place.data === null) return { kind: "invalid", field: "barangayId" };
  const parsedPlace = barangayRow.safeParse(place.data);
  if (!parsedPlace.success) return log("barangay", "unexpected-shape");
  const barangay = parsedPlace.data.name;

  const created = await call("create", () => deps.store.create({ barangayId, fullName, email, language }));
  if (created === null) return { kind: "failed" };
  if (created.error) {
    if (created.error.code === "P0001" && created.error.hint === "has_captain") return { kind: "has-captain", barangay };
    if (created.error.code === "P0001" && created.error.hint === "open_invite") return { kind: "open-invite", barangay };
    if (created.error.code === "P0001" && created.error.hint === "open_application") return { kind: "open-application", barangay };
    if (created.error.code === "P0001" && created.error.hint === "rate_limited") return { kind: "rate-limited" };
    // Two admins inviting the same barangay at once: the unique index catches the second.
    if (created.error.code === "23505") return { kind: "open-invite", barangay };
    if (created.error.code === "22023") return { kind: "invalid", field: "barangayId" };
    return log("create", created.error.code ?? "unknown");
  }
  const row = createdRow.safeParse(created.data);
  if (!row.success) return log("create", "unexpected-shape");
  const { invite_id: inviteId, send_id: sendId, code, expires_at: expiresAt } = row.data[0];

  const delivered = await deliver(deps, {
    inviteId,
    sendId,
    code,
    expiresAt,
    fullName,
    email,
    language,
    barangay,
    city: parsedPlace.data.cities.name,
  });
  return delivered === "sent" ? { kind: "sent", email, language } : { kind: "not-sent", email };
}

/**
 * Emails one send of an invite (the first one or a resend) and marks it sent.
 * The idempotency key is per send: one key per invite would make Resend replay
 * the first email, with its dead code, for 24 hours.
 */
async function deliver(
  deps: { store: InviteStore; email: EmailSender; baseUrl: string },
  a: {
    inviteId: string;
    sendId: string;
    code: string;
    expiresAt: string;
    fullName: string;
    email: string;
    language: Locale;
    barangay: string;
    city: string;
  },
): Promise<"sent" | "not-sent"> {
  let message: ReturnType<typeof captainInviteEmail>;
  try {
    message = captainInviteEmail({
      locale: a.language,
      fullName: a.fullName,
      barangay: a.barangay,
      city: a.city,
      code: a.code,
      joinUrl: joinUrl(deps.baseUrl, a.language, a.code),
      expiresAt: new Date(a.expiresAt),
    });
  } catch (error) {
    // e.g. a bad APP_URL: the invite is saved, so it stays Not sent with the usual message.
    console.error("admin invites: email render failed", { invite: a.inviteId, code: errorName(error) });
    return "not-sent";
  }
  const sent = await deps.email.send({ to: a.email, ...message, idempotencyKey: `captain-invite/${a.sendId}` });
  if (!sent.ok) {
    console.error("admin invites: email failed", { invite: a.inviteId, code: sent.code });
    return "not-sent";
  }

  const marked = await call("mark-sent", () => deps.store.markSent(a.sendId));
  if (marked?.error) {
    // The email went out; only the status write failed. The admin is told it was
    // sent (it was); the list shows Not sent, and a resend sends a new code.
    console.error("admin invites: mark-sent failed", { invite: a.inviteId, code: marked.error.code ?? "unknown" });
  }
  return "sent";
}

/** Resend and revoke take one invite id from the list. */
const inviteAction = z.object({ inviteId: z.uuid() });

export type ResendResult =
  | { kind: "sent"; email: string; language: Locale }
  | { kind: "not-sent"; email: string }
  /** Used or revoked: nothing to resend (the list was out of date). */
  | { kind: "not-resendable" }
  /** The barangay got a captain since: shown on the list row it belongs to. */
  | { kind: "has-captain" }
  /** An expired invite whose barangay has another open invite now. */
  | { kind: "open-invite" }
  /** A captain has started joining for the barangay since (an open application). */
  | { kind: "open-application" }
  | { kind: "rate-limited" }
  | { kind: "invalid" }
  | { kind: "failed" };

/** Resend: a new code (the old one stops working), a new 7 days, then the email. */
export async function resendInvite(
  deps: { store: InviteStore; email: EmailSender; baseUrl: string },
  form: Record<string, unknown>,
): Promise<ResendResult> {
  const input = inviteAction.safeParse(form);
  if (!input.success) return { kind: "invalid" };

  const answer = await call("resend", () => deps.store.resend(input.data.inviteId));
  if (answer === null) return { kind: "failed" };
  if (answer.error) {
    const { code, hint } = answer.error;
    if (code === "P0001" && hint === "not_resendable") return { kind: "not-resendable" };
    if (code === "P0001" && hint === "rate_limited") return { kind: "rate-limited" };
    if (code === "P0001" && hint === "has_captain") return { kind: "has-captain" };
    if (code === "P0001" && hint === "open_invite") return { kind: "open-invite" };
    if (code === "P0001" && hint === "open_application") return { kind: "open-application" };
    // Another admin reopened an invite for the same barangay at the same moment.
    if (code === "23505") return { kind: "open-invite" };
    if (code === "22023") return { kind: "invalid" };
    return log("resend", code ?? "unknown");
  }
  const row = resentRow.safeParse(answer.data);
  if (!row.success) return log("resend", "unexpected-shape");
  const r = row.data[0];

  const delivered = await deliver(deps, {
    inviteId: r.invite_id,
    sendId: r.send_id,
    code: r.code,
    expiresAt: r.expires_at,
    fullName: r.full_name,
    email: r.email,
    language: r.language,
    barangay: r.barangay_name,
    city: r.city_name,
  });
  return delivered === "sent" ? { kind: "sent", email: r.email, language: r.language } : { kind: "not-sent", email: r.email };
}

export type RevokeResult = { kind: "revoked" } | { kind: "not-revocable" } | { kind: "invalid" } | { kind: "failed" };

/** Revoke: the code stops working at once. */
export async function revokeInvite(store: InviteStore, form: Record<string, unknown>): Promise<RevokeResult> {
  const input = inviteAction.safeParse(form);
  if (!input.success) return { kind: "invalid" };
  const answer = await call("revoke", () => store.revoke(input.data.inviteId));
  if (answer === null) return { kind: "failed" };
  if (answer.error) {
    if (answer.error.code === "P0001" && answer.error.hint === "not_revocable") return { kind: "not-revocable" };
    if (answer.error.code === "22023") return { kind: "invalid" };
    return log("revoke", answer.error.code ?? "unknown");
  }
  return { kind: "revoked" };
}

// ── The sent-invites list ────────────────────────────────────────────────────

export const INVITE_PAGE_SIZE = 25;
export const INVITE_STATUSES = ["not_sent", "sent", "used", "expired", "revoked"] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

export type SentInvite = {
  id: string;
  fullName: string;
  email: string;
  barangay: string;
  city: string;
  /** An invite to an invented place (slice 2.3.0: the "Test" chip in Sent invites). */
  isTest: boolean;
  status: InviteStatus;
  sentAt: Date | null;
  expiresAt: Date;
};

export type InviteListResult =
  | { kind: "ok"; rows: SentInvite[]; page: number; pageCount: number; total: number }
  | { kind: "past-end" }
  | { kind: "failed" };

const listRows = z.array(
  z.object({
    invite_id: z.uuid(),
    full_name: z.string().min(1),
    email: z.string().min(1),
    barangay_name: z.string().min(1),
    city_name: z.string().min(1),
    is_test: z.boolean(),
    status: z.enum(INVITE_STATUSES),
    sent_at: z.string().nullable(),
    expires_at: z.string(),
    total_count: z.number().int().nonnegative(),
  }),
);

/** Resend is offered on Not sent, Sent and Expired invites; revoke on open ones. */
export const canResend = (status: InviteStatus) => status === "not_sent" || status === "sent" || status === "expired";
export const canRevoke = (status: InviteStatus) => status === "not_sent" || status === "sent";

/** One page of sent invites, newest first. An empty page past the first is "past-end". */
export async function listInvites(store: InviteStore, page: number): Promise<InviteListResult> {
  const answer = await call("list", () => store.list(page));
  if (answer === null) return { kind: "failed" };
  if (answer.error) return log("list", answer.error.code ?? "unknown");
  const parsed = listRows.safeParse(answer.data);
  if (!parsed.success) return log("list", "unexpected-shape");
  if (parsed.data.length === 0 && page > 1) return { kind: "past-end" };
  const total = parsed.data[0]?.total_count ?? 0;
  return {
    kind: "ok",
    page,
    total,
    pageCount: Math.max(1, Math.ceil(total / INVITE_PAGE_SIZE)),
    rows: parsed.data.map((r) => ({
      id: r.invite_id,
      fullName: r.full_name,
      email: r.email,
      barangay: r.barangay_name,
      city: r.city_name,
      isTest: r.is_test,
      status: r.status,
      sentAt: r.sent_at === null ? null : new Date(r.sent_at),
      expiresAt: new Date(r.expires_at),
    })),
  };
}

const provinceRows = z
  .array(z.object({ psgc_code: z.string().regex(/^\d{10}$/), name: z.string().min(1), cities: z.array(z.unknown()) }))
  .min(1);
const provinceParam = z.string().regex(/^\d{10}$/);

export type InviteProvince = { code: string; name: string };
export type InviteFormData = {
  provinces: InviteProvince[];
  province: InviteProvince;
  /** False when `?province=` chose it: then the URL keeps it (language switch, list pages). */
  isDefault: boolean;
  barangays: InviteBarangay[];
};

const byName = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/**
 * What the invite form needs: the provinces, the chosen one (`?province=<PSGC code>`)
 * and its barangays. The default is the first province, by name, with real places:
 * Bukidnon sorts first but holds test places only (slice 2.2.7). An unknown code
 * gets the default. Null on any failure.
 */
export async function inviteFormData(store: InviteStore, wanted?: string): Promise<InviteFormData | null> {
  const answer = await call("provinces", () => store.provinces());
  if (answer === null) return null;
  const parsed = provinceRows.safeParse(answer.data);
  if (answer.error || !parsed.success) {
    log("provinces", answer.error?.code ?? "unexpected-shape");
    return null;
  }
  const sorted = [...parsed.data].sort((a, b) => byName.compare(a.name, b.name));
  const fallback = sorted.find((p) => p.cities.length > 0) ?? sorted[0];
  const code = provinceParam.safeParse(wanted);
  const chosen = (code.success && sorted.find((p) => p.psgc_code === code.data)) || fallback;
  const barangays = await inviteBarangays(store, chosen.psgc_code);
  if (barangays === null) return null;
  return {
    provinces: sorted.map((p) => ({ code: p.psgc_code, name: p.name })),
    province: { code: chosen.psgc_code, name: chosen.name },
    isDefault: chosen === fallback,
    barangays,
  };
}

/** The picker's barangays for one province, sorted as the database sorts them; null on any failure. */
export async function inviteBarangays(store: InviteStore, provinceCode: string): Promise<InviteBarangay[] | null> {
  const answer = await call("picker", () => store.pickerRows(provinceCode));
  if (answer === null) return null;
  if (answer.error) {
    log("picker", answer.error.code ?? "unknown");
    return null;
  }
  const parsed = pickerRows.safeParse(answer.data);
  if (!parsed.success) {
    log("picker", "unexpected-shape");
    return null;
  }
  return parsed.data.map((r) => ({
    id: r.barangay_id,
    name: r.barangay_name,
    city: r.city_name,
    state: r.state,
    isTest: r.is_test,
    search: toSearchName(`${r.barangay_name} ${r.city_name}`),
  }));
}

async function call<T>(step: string, run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (error) {
    console.error("admin invites: call failed", { step, code: errorName(error) });
    return null;
  }
}

/** The error's class name only (TypeError, …): never its message, which can echo input. */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}

function log(step: string, code: string): { kind: "failed" } {
  console.error("admin invites: failed", { step, code });
  return { kind: "failed" };
}
