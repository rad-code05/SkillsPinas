import { toSearchName } from "@/lib/search-name";

/** Rows the invite form's picker shows at once (the canvas shows 4; 7 barangays are called San Isidro). */
export const PICKER_ROWS = 8;

/**
 * The barangays matching what was typed: every word must appear in the folded
 * "name city" text, so "san isidro claver" finds the one in Claver. Barangays whose
 * own name matches come first ("San Isidro" is also a municipality with 18
 * barangays), each group in the list's order. The picked barangay stays visible.
 */
export function matchBarangays<T extends { id: string; name: string; search: string }>(
  list: readonly T[],
  query: string,
  selectedId: string | null,
  limit = PICKER_ROWS,
): { shown: T[]; more: number } {
  const words = toSearchName(query).split(" ").filter(Boolean);
  const all = words.length === 0 ? [...list] : list.filter((b) => words.every((w) => b.search.includes(w)));
  const byName = (b: T) => words.every((w) => toSearchName(b.name).includes(w));
  const matches = [...all.filter(byName), ...all.filter((b) => !byName(b))];
  let shown = matches.slice(0, limit);
  const selected = selectedId === null ? undefined : list.find((b) => b.id === selectedId);
  if (selected && !shown.includes(selected)) shown = [selected, ...shown.slice(0, limit - 1)];
  return { shown, more: Math.max(0, matches.length - shown.filter((b) => matches.includes(b)).length) };
}
