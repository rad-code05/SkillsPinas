/**
 * The search form of a place name: lowercase, accents removed, single spaces.
 * Must agree with `barangays.search_name` in the database (lower + translate, see
 * supabase/migrations/*_places_schema.sql), so "osmena" finds "Osmeña".
 */
export function toSearchName(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // combining accents left by NFD (ñ → n + ˜)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
