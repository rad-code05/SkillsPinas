/**
 * A barangay's status in the admin list, derived by public.admin_list_barangays
 * (slice 2.3.0), in the order the Status filter lists them. Must match the values in
 * that function. `not_invited` is shown as "Not activated" (canvas AdminBarangays).
 */
export const BARANGAY_STATUSES = ["not_invited", "invited", "awaiting_check", "returned", "activated"] as const;
export type BarangayStatus = (typeof BARANGAY_STATUSES)[number];
