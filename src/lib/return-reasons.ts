// Return with reasons (story 2.3, slice 2.3.3; canvas AdminBarangays): the reasons an
// admin can pick, and the note's limit. Must match public.admin_return_application and
// the check on public.application_returns. "Not the current office holder" is Reject's
// reason (2.3.4), not a return's: a new upload can't fix it (user, 2026-12-30).

export const RETURN_REASONS = ["name_mismatch", "unreadable", "other"] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

/** The note to the captain: at most this many characters (required for "other"). */
export const RETURN_NOTE_MAX = 500;

/** Message keys are letters only (the translation sheet's rule). */
export const RETURN_REASON_KEY = { name_mismatch: "nameMismatch", unreadable: "unreadable", other: "other" } as const satisfies Record<ReturnReason, string>;
