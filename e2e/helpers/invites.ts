import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

// Captain invites in e2e (slice 2.1.0): the outbox the app's fake email sender
// writes (src/server/email/fake.ts) and the invite rows in the LOCAL database.
// captain_invites is granted to nobody but admins through functions, so this
// connects as the local superuser and refuses any other host.

const LOCAL_DB_URL = process.env.LOCAL_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const OUTBOX = path.resolve(process.env.EMAIL_OUTBOX_DIR ?? ".outbox");

async function withDb<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const host = new URL(LOCAL_DB_URL).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`invites helper: refusing ${host}; local stack only`);
  const sql = postgres(LOCAL_DB_URL, { max: 1, onnotice: () => undefined });
  try {
    return await run(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * Removes every invite for this barangay (by its unique name) or made by this user,
 * with their events (slice 2.1.1), and every event this user recorded.
 */
export const deleteInvites = (where: { barangay?: string; createdBy?: string }) =>
  withDb(async (sql) => {
    if (where.barangay) {
      const barangay = sql`(select id from public.barangays where name = ${where.barangay})`;
      await sql`delete from public.captain_invite_events where invite_id in (select id from public.captain_invites where barangay_id = ${barangay})`;
      await sql`delete from public.captain_invites where barangay_id = ${barangay}`;
    }
    if (where.createdBy) {
      await sql`delete from public.captain_invite_events
        where admin_id = ${where.createdBy} or invite_id in (select id from public.captain_invites where created_by = ${where.createdBy})`;
      await sql`delete from public.captain_invites where created_by = ${where.createdBy}`;
    }
  });

/** What was done to the invite sent to this address, oldest first: action and admin. */
export const inviteEvents = (email: string) =>
  withDb(
    (sql) => sql<{ action: string; admin_id: string }[]>`
      select e.action::text, e.admin_id from public.captain_invite_events e
      join public.captain_invites ci on ci.id = e.invite_id
      where ci.email = ${email} order by e.created_at, e.id`,
  );

/** Records `count` more resends by this admin on the invite sent to this address (the rate limit). */
export const addResendEvents = (email: string, adminId: string, count: number) =>
  withDb(async (sql) => {
    await sql`insert into public.captain_invite_events (invite_id, action, admin_id)
      select (select id from public.captain_invites where email = ${email}), 'resent', ${adminId} from generate_series(1, ${count})`;
  });

/** The invite sent to this address: status, and who made it. */
export const inviteRow = (email: string) =>
  withDb(async (sql) => {
    const rows = await sql<{ status: string; created_by: string; language: string; sent_at: Date | null }[]>`
      select status::text, created_by, language, sent_at from public.captain_invites where email = ${email}`;
    return rows[0];
  });

/** Whether this code is the one stored (as its SHA-256) for the invite sent to this address. */
export const codeMatchesStoredHash = (email: string, code: string) =>
  withDb(async (sql) => {
    const rows = await sql<{ matches: boolean }[]>`
      select code_hash = encode(extensions.digest(${code}, 'sha256'), 'hex') as matches
      from public.captain_invites where email = ${email}`;
    return rows[0]?.matches === true;
  });

type OutboxMessage = { to: string; subject: string; html: string; text: string; idempotencyKey: string };

/** The messages the fake sender wrote for this address, oldest first. */
export async function outboxFor(to: string): Promise<OutboxMessage[]> {
  let files: string[];
  try {
    files = (await readdir(OUTBOX)).filter((f) => f.endsWith(".json")).sort();
  } catch {
    return [];
  }
  const messages = await Promise.all(files.map(async (f) => JSON.parse(await readFile(path.join(OUTBOX, f), "utf8")) as OutboxMessage));
  return messages.filter((m) => m.to === to);
}
