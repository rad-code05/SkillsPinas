import postgres from "postgres";

// Breaks and repairs database grants for the error tests (e2e/db-errors/), on the
// LOCAL Supabase stack only. It connects as the local superuser, so it refuses any
// host but this machine: never point it at the hosted database.
// The SQL is fixed text (no input reaches it).

const LOCAL_DB_URL = process.env.LOCAL_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres";

const BREAKS = {
  /** The barangay list's database call: the page shows its inline error card. */
  barangayList: {
    revoke: "revoke execute on function public.admin_list_barangays(integer, text, text, text, text) from authenticated",
    grant: "grant execute on function public.admin_list_barangays(integer, text, text, text, text) to authenticated",
  },
  /** The application screen's database call (slice 2.3.1): the page shows its error card. */
  barangayApplication: {
    revoke: "revoke execute on function public.admin_barangay_application(uuid) from authenticated",
    grant: "grant execute on function public.admin_barangay_application(uuid) to authenticated",
  },
  /** Activate (slice 2.3.2): the form says the barangay couldn't be activated. */
  activate: {
    revoke: "revoke execute on function public.admin_activate_barangay(uuid, date) from authenticated",
    grant: "grant execute on function public.admin_activate_barangay(uuid, date) to authenticated",
  },
  /** Return with reasons (slice 2.3.3): the form says it couldn't be returned and keeps the picks. */
  returnApplication: {
    revoke: "revoke execute on function public.admin_return_application(uuid, text[], public.proof_document_kind[], text) from authenticated",
    grant: "grant execute on function public.admin_return_application(uuid, text[], public.proof_document_kind[], text) to authenticated",
  },
  /** The invite form's barangay picker (slice 2.1.0): the invites page shows its error card. */
  invitePicker: {
    revoke: "revoke execute on function public.admin_invite_barangays(text) from authenticated",
    grant: "grant execute on function public.admin_invite_barangays(text) to authenticated",
  },
  /** The sent-invites list (slice 2.1.1): the list shows its error card, the form still works. */
  inviteList: {
    revoke: "revoke execute on function public.admin_list_captain_invites(integer) from authenticated",
    grant: "grant execute on function public.admin_list_captain_invites(integer) to authenticated",
  },
  /** The join page's code check (slice 2.2.0): the page shows "Something went wrong". */
  joinCodeCheck: {
    revoke: "revoke execute on function public.check_captain_invite_code(text, text) from anon",
    grant: "grant execute on function public.check_captain_invite_code(text, text) to anon",
  },
  /** The join's claim right after the sign-up (slice 2.2.1): "Something went wrong", the account is kept. */
  joinClaim: {
    revoke: "revoke execute on function public.claim_captain_invite(text) from authenticated",
    grant: "grant execute on function public.claim_captain_invite(text) to authenticated",
  },
  /** The documents step's record after the byte check (slice 2.2.2): "The upload didn't work", Try again. */
  recordDocument: {
    revoke: "revoke execute on function public.record_proof_document(public.proof_document_kind, text) from authenticated",
    grant: "grant execute on function public.record_proof_document(public.proof_document_kind, text) to authenticated",
  },
  /** "Send for checking" (slice 2.2.3): "Your application wasn't sent", the application stays unfinished. */
  submitApplication: {
    revoke: "revoke execute on function public.submit_captain_application(boolean) from authenticated",
    grant: "grant execute on function public.submit_captain_application(boolean) to authenticated",
  },
  /** requireRole()'s user lookup: every console page shows the console error page. */
  userLookup: {
    revoke: "revoke select on public.user_identities from authenticated",
    grant: "grant select on public.user_identities to authenticated",
  },
} as const;

export type DbBreak = keyof typeof BREAKS;

function connect() {
  const host = new URL(LOCAL_DB_URL).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`local-db: refusing to change grants on ${host}; the error tests run on the local stack only`);
  }
  return postgres(LOCAL_DB_URL, { max: 1, onnotice: () => undefined });
}

async function run(statements: string[]) {
  const sql = connect();
  try {
    await sql.unsafe(statements.join(";\n"));
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export const breakGrant = (which: DbBreak) => run([BREAKS[which].revoke]);
export const repairGrant = (which: DbBreak) => run([BREAKS[which].grant]);
/** Every grant back as the migrations set it (also repairs a run that crashed half-way). */
export const repairAllGrants = () => run(Object.values(BREAKS).map((b) => b.grant));
