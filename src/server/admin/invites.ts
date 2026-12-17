import { z } from "zod";
import type { Locale } from "@/i18n/routing";
import { toSearchName } from "@/lib/search-name";
import type { Db } from "@/server/db/supabase";
import { captainInviteEmail } from "@/server/email/captain-invite";
import type { EmailSender } from "@/server/email/types";

// Captain invites (story 2.1, slice 2.1.0). The database owns the rules
// (admin only, one open invite per barangay, no invite where a captain exists,
// code made and hashed there); this service checks input at the boundary, sends
// the email and turns every outcome into a result the form can show.
// Logs carry codes and ids only: never names, emails or invite codes.

export const LANGUAGES = ["en", "tl", "ceb"] as const satisfies readonly Locale[];

/** What the picker shows next to each barangay (public.admin_invite_barangays). */
export type BarangayInviteState = "no_captain" | "has_captain" | "invite_sent" | "invite_not_sent";
export type InviteBarangay = { id: string; name: string; city: string; state: BarangayInviteState; search: string };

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
  | { kind: "failed" };

type DbError = { code?: string; hint?: string | null } | null;

/** Where invites are stored: Supabase as the signed-in admin in the app, a fake in tests. */
export interface InviteStore {
  barangay(id: string): Promise<{ data: unknown; error: DbError }>;
  create(args: { barangayId: string; fullName: string; email: string; language: Locale }): Promise<{ data: unknown; error: DbError }>;
  markSent(inviteId: string): Promise<{ error: DbError }>;
  pickerRows(provinceCode: string): Promise<{ data: unknown; error: DbError }>;
  provinces(): Promise<{ data: unknown; error: DbError }>;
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
    markSent: async (inviteId) => db.rpc("admin_mark_captain_invite_sent", { p_invite_id: inviteId }),
    pickerRows: async (provinceCode) => db.rpc("admin_invite_barangays", { p_province_code: provinceCode }),
    provinces: async () => db.from("provinces").select("psgc_code, name").order("name"),
  };
}

const barangayRow = z.object({ name: z.string().min(1), cities: z.object({ name: z.string().min(1) }) });
const createdRow = z.array(z.object({ invite_id: z.uuid(), code: z.string().regex(/^[A-HJ-NP-Z2-9]{10}$/), expires_at: z.string() })).length(1);
const pickerRows = z.array(
  z.object({
    barangay_id: z.uuid(),
    barangay_name: z.string().min(1),
    city_name: z.string().min(1),
    state: z.enum(["no_captain", "has_captain", "invite_sent", "invite_not_sent"]),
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
    // Two admins inviting the same barangay at once: the unique index catches the second.
    if (created.error.code === "23505") return { kind: "open-invite", barangay };
    if (created.error.code === "22023") return { kind: "invalid", field: "barangayId" };
    return log("create", created.error.code ?? "unknown");
  }
  const row = createdRow.safeParse(created.data);
  if (!row.success) return log("create", "unexpected-shape");
  const { invite_id: inviteId, code, expires_at: expiresAt } = row.data[0];

  let message: ReturnType<typeof captainInviteEmail>;
  try {
    message = captainInviteEmail({
      locale: language,
      fullName,
      barangay,
      city: parsedPlace.data.cities.name,
      code,
      joinUrl: joinUrl(deps.baseUrl, language, code),
      expiresAt: new Date(expiresAt),
    });
  } catch (error) {
    // e.g. a bad APP_URL: the invite is saved, so it stays Not sent with the usual message.
    console.error("admin invites: email render failed", { invite: inviteId, code: errorName(error) });
    return { kind: "not-sent", email };
  }
  const sent = await deps.email.send({ to: email, ...message, idempotencyKey: `captain-invite/${inviteId}` });
  if (!sent.ok) {
    console.error("admin invites: email failed", { invite: inviteId, code: sent.code });
    return { kind: "not-sent", email };
  }

  const marked = await call("mark-sent", () => deps.store.markSent(inviteId));
  if (marked === null || marked.error) {
    // The email went out; only the status write failed. The admin is told it was
    // sent (it was); the list shows Not sent until a resend (2.1.1).
    if (marked?.error) console.error("admin invites: mark-sent failed", { invite: inviteId, code: marked.error.code ?? "unknown" });
  }
  return { kind: "sent", email, language };
}

const provinceRows = z.array(z.object({ psgc_code: z.string().regex(/^\d{10}$/), name: z.string().min(1) })).min(1);

/**
 * What the invite form needs: the province and its barangays. Only Surigao del
 * Norte is loaded, so the first province (by name) is the one; a second province
 * needs a province choice on the form (docs/follow-ups.md). Null on any failure.
 */
export async function inviteFormData(store: InviteStore): Promise<{ province: string; barangays: InviteBarangay[] } | null> {
  const answer = await call("provinces", () => store.provinces());
  if (answer === null) return null;
  const parsed = provinceRows.safeParse(answer.data);
  if (answer.error || !parsed.success) {
    log("provinces", answer.error?.code ?? "unexpected-shape");
    return null;
  }
  const [province] = parsed.data;
  const barangays = await inviteBarangays(store, province.psgc_code);
  return barangays === null ? null : { province: province.name, barangays };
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
