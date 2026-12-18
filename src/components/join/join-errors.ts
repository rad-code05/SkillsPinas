// Clerk's answer when the invite's email already has a sign-in account (a sign-up
// whose claim never ran: docs/follow-ups.md, slice 2.2.3). Raw Clerk text is never shown.
export function emailAlreadyHasAccount(error: unknown): boolean {
  const errors = (error as { errors?: unknown } | null | undefined)?.errors;
  return Array.isArray(errors) && errors.some((item) => (item as { code?: unknown } | null)?.code === "form_identifier_exists");
}
