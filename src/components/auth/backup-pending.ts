// Set in sessionStorage (to the Clerk user id) when the authenticator is accepted,
// cleared when the backup codes are confirmed. Clerk ends the setup task at that
// same moment, so without it a reload, a language switch or the back button on the
// backup step would skip past the codes (shown only once) and they would be lost.
// Read by the sign-in pages (SignInFlow), which make a new set; set by them and by
// the captain join. Holds no codes: after a remount, a new set replaces the old one.
export const BACKUP_PENDING = "skillspinas.admin.backupPending";
