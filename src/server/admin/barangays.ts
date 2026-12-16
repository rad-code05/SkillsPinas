import { z } from "zod";
import type { Db } from "@/server/db/supabase";

// The admin barangay list (story 1.6). The database decides who may read it
// (public.admin_list_barangays raises 42501 unless app.is_admin()); this service
// checks the answer's shape and turns errors into results the page can show.

/** Rows per page: fixed in public.admin_list_barangays. */
export const BARANGAY_PAGE_SIZE = 50;
const MAX_PAGE = 100_000;

/** `?page=` from the URL: a whole number from 1, anything else means page 1. */
const pageParam = z.coerce.number().int().min(1).max(MAX_PAGE).catch(1);

export function pageFromParam(value: string | string[] | undefined): number {
  const first = Array.isArray(value) ? value[0] : value;
  // Only plain digits: Number() would also read "1e3" and "0x10".
  return first !== undefined && /^\s*\d+\s*$/.test(first) ? pageParam.parse(first) : 1;
}

export type BarangayListRow = { id: string; name: string; city: string; province: string };

export type BarangayListResult =
  | { kind: "ok"; rows: BarangayListRow[]; page: number; pageCount: number; total: number; from: number; to: number }
  | { kind: "empty" }
  | { kind: "past-end" }
  | { kind: "failed" };

/** Where the list comes from: Supabase in the app, a fake in tests. */
export interface AdminBarangaysSource {
  list(args: { page: number }): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
}

export function supabaseAdminBarangays(db: Db): AdminBarangaysSource {
  return {
    list: async ({ page }) => db.rpc("admin_list_barangays", { p_page: page }),
  };
}

const rows = z.array(
  z.object({
    barangay_id: z.uuid(),
    barangay_name: z.string().min(1),
    city_name: z.string().min(1),
    province_name: z.string().min(1),
    total_count: z.number().int().nonnegative(),
  }),
);

export async function listBarangaysForAdmin(source: AdminBarangaysSource, page: number): Promise<BarangayListResult> {
  let answer: Awaited<ReturnType<AdminBarangaysSource["list"]>>;
  try {
    answer = await source.list({ page });
  } catch {
    console.error("admin barangays: list failed", { code: "network" });
    return { kind: "failed" };
  }
  if (answer.error) {
    // The code only: messages can echo input, and nothing personal belongs in logs.
    console.error("admin barangays: list failed", { code: answer.error.code ?? "unknown" });
    // 42501 (not an admin in the database) too: requireRole() already let this person in,
    // so a refusal here means a setup problem, not a visitor to turn away.
    return { kind: "failed" };
  }
  const parsed = rows.safeParse(answer.data);
  if (!parsed.success) {
    console.error("admin barangays: list failed", { code: "unexpected-shape" });
    return { kind: "failed" };
  }
  if (parsed.data.length === 0) return page > 1 ? { kind: "past-end" } : { kind: "empty" };

  const total = parsed.data[0].total_count;
  const from = (page - 1) * BARANGAY_PAGE_SIZE + 1;
  return {
    kind: "ok",
    rows: parsed.data.map((r) => ({ id: r.barangay_id, name: r.barangay_name, city: r.city_name, province: r.province_name })),
    page,
    pageCount: Math.max(1, Math.ceil(total / BARANGAY_PAGE_SIZE)),
    total,
    from,
    to: from + parsed.data.length - 1,
  };
}
