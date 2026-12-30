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

/**
 * The messages the fake sender wrote for this address, oldest first. `since` (ms)
 * keeps only messages written from then on: the outbox is never cleared, and two
 * barangays in different cities, or runs, can share a name (slice 2.2.5).
 */
export async function outboxFor(to: string, since = 0): Promise<OutboxMessage[]> {
  let files: string[];
  try {
    // Each file name starts with Date.now() when it was written (src/server/email/fake.ts).
    files = (await readdir(OUTBOX)).filter((f) => f.endsWith(".json") && Number(f.split("-")[0]) >= since).sort();
  } catch {
    return [];
  }
  const messages = await Promise.all(files.map(async (f) => JSON.parse(await readFile(path.join(OUTBOX, f), "utf8")) as OutboxMessage));
  return messages.filter((m) => m.to === to);
}

export type SeededInvite = { code: string; fullName: string; barangay: string; city: string; ownerId: string };

/**
 * An invite with a code we know, for the join page (slice 2.2.0): on a random
 * real barangay with no captain, no open invite and no open application, made by a throwaway user row (no
 * Clerk account; nobody signs in as it). Remove it with deleteSeededInvite.
 */
export const seedInvite = (
  opts: { status?: "sent" | "not_sent" | "used" | "revoked" | "expired"; expiresInHours?: number; email?: string; barangay?: string } = {},
) =>
  withDb(async (sql) => {
    const code = randomCode();
    const fullName = `Juana Join-Test ${code.slice(0, 4)}`;
    const [owner] = await sql<{ id: string }[]>`
      insert into public.users (display_name, status) values ('e2e invite owner', 'active') returning id`;
    for (let attempt = 0; ; attempt++) {
      try {
        const [row] = await sql<{ barangay: string; city: string }[]>`
          with pick as (
            select b.id, b.name, c.name as city from public.barangays b
            join public.cities c on c.id = b.city_id
            -- Not the test barangay: admin-invites.spec.ts sends to it and clears its invites first.
            -- A named barangay (slice 2.3.1: the test barangay, from a test that runs alone), or a random real one.
            where ${opts.barangay ? sql`b.name = ${opts.barangay}` : sql`not b.is_test`}
              and not exists (select 1 from public.user_roles r where r.barangay_id = b.id)
              and not exists (select 1 from public.captain_invites ci where ci.barangay_id = b.id and ci.status in ('not_sent', 'sent'))
              -- A parallel test's claimed invite is "used", but its application is still open:
              -- the join would refuse this barangay ("Someone has already started joining").
              and not exists (select 1 from public.captain_applications a where a.barangay_id = b.id
                              and a.status in ('unfinished', 'awaiting_check', 'returned'))
            order by random() limit 1
          ), made as (
            insert into public.captain_invites (barangay_id, full_name, email, language, code_hash, status, expires_at, created_by, send_id)
            select pick.id, ${fullName}, ${opts.email ?? `join-${code.toLowerCase()}@example.com`}, 'en',
                   encode(extensions.digest(${code}, 'sha256'), 'hex'), ${opts.status ?? "sent"},
                   now() + make_interval(hours => ${opts.expiresInHours ?? 168}), ${owner!.id}, gen_random_uuid()
            from pick returning barangay_id
          )
          select pick.name as barangay, pick.city from pick join made on made.barangay_id = pick.id`;
        return { code, fullName, barangay: row!.barangay, city: row!.city, ownerId: owner!.id } satisfies SeededInvite;
      } catch (error) {
        // Two tests picked the same barangay at once: pick again.
        if (attempt >= 5 || (error as { code?: string }).code !== "23505") throw error;
      }
    }
  });

export const deleteSeededInvite = (invite: SeededInvite | undefined) =>
  invite
    ? withDb(async (sql) => {
        // A captain who joined with it (slice 2.2.1): their user row (the application goes with it).
        await sql`delete from public.users where id in (
          select a.user_id from public.captain_applications a
          join public.captain_invites ci on ci.id = a.invite_id where ci.created_by = ${invite.ownerId})`;
        await sql`delete from public.captain_invites where created_by = ${invite.ownerId}`;
        await sql`delete from public.users where id = ${invite.ownerId}`;
      })
    : Promise.resolve();

/**
 * Seeded invites older than an hour that an interrupted run left behind: their owner
 * ("e2e invite owner") and a captain who joined with one. Never touches other rows.
 */
export const deleteLeftoverSeededInvites = () =>
  withDb(async (sql) => {
    const owners = sql`select id from public.users where display_name = 'e2e invite owner' and created_at < now() - interval '1 hour'`;
    await sql`delete from public.users where id in (
      select a.user_id from public.captain_applications a
      join public.captain_invites ci on ci.id = a.invite_id where ci.created_by in (${owners}))`;
    await sql`delete from public.captain_invites where created_by in (${owners})`;
    await sql`delete from public.users where id in (${owners})`;
  });

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => ALPHABET[b % 32]).join("");
}

/** A made-up visitor IP (the 198.18.0.0/15 benchmarking range), so each test has its own 10 tries. */
export function testIp(): string {
  const b = crypto.getRandomValues(new Uint8Array(2));
  return `198.18.${b[0]}.${b[1]}`;
}

/** The invite's application and the joined user, as the database has them (slice 2.2.1). */
export const joinedApplication = (code: string) =>
  withDb(async (sql) => {
    const rows = await sql<{ invite_status: string; application_status: string | null; display_name: string | null }[]>`
      select ci.status::text as invite_status, a.status::text as application_status, u.display_name
      from public.captain_invites ci
      left join public.captain_applications a on a.invite_id = ci.id
      left join public.users u on u.id = a.user_id
      where ci.code_hash = encode(extensions.digest(${code}, 'sha256'), 'hex')`;
    return rows[0];
  });

/** The invite's application and barangay ids (slice 2.3.2: the admin opens its page). */
export const applicationIds = (code: string) =>
  withDb(async (sql) => {
    const [row] = await sql<{ application_id: string; barangay_id: string }[]>`
      select a.id as application_id, a.barangay_id from public.captain_applications a
      join public.captain_invites ci on ci.id = a.invite_id
      where ci.code_hash = encode(extensions.digest(${code}, 'sha256'), 'hex')`;
    if (!row) throw new Error("applicationIds: no application for this invite");
    return { applicationId: row.application_id, barangayId: row.barangay_id };
  });

/** Sets an application's status by hand, e.g. another admin returning it meanwhile (slice 2.3.2). */
export const setApplicationStatus = (applicationId: string, status: "returned") =>
  withDb((sql) => sql`update public.captain_applications set status = ${status} where id = ${applicationId}`);

/** Changes the captain's email on an application's invite (where the decision email goes; slice 2.3.3). */
export const setApplicationEmail = (applicationId: string, email: string) =>
  withDb((sql) => sql`update public.captain_invites ci set email = ${email}
                      from public.captain_applications a where a.id = ${applicationId} and ci.id = a.invite_id`);

/** Sets a seeded invite's status, e.g. revoked while the captain is on the password step. */
export const setInviteStatus = (code: string, status: "revoked" | "sent") =>
  withDb((sql) => sql`update public.captain_invites set status = ${status}
                      where code_hash = encode(extensions.digest(${code}, 'sha256'), 'hex')`);

/** The application's proof-of-office rows (slice 2.2.2), oldest first. */
export const applicationDocuments = (code: string) =>
  withDb((sql) => sql<{ kind: string; mime_type: string; storage_path: string }[]>`
      select d.kind::text as kind, d.mime_type, d.storage_path
      from public.application_documents d
      join public.captain_applications a on a.id = d.application_id
      join public.captain_invites ci on ci.id = a.invite_id
      where ci.code_hash = encode(extensions.digest(${code}, 'sha256'), 'hex')
      order by d.created_at`);

/** The names of the files in the application's folder of the proof-of-office bucket. */
export const applicationFiles = (code: string) =>
  withDb(async (sql) => {
    const rows = await sql<{ name: string }[]>`
      select o.name from storage.objects o
      join public.captain_applications a on a.id::text = split_part(o.name, '/', 1)
      join public.captain_invites ci on ci.id = a.invite_id
      where o.bucket_id = 'proof-of-office'
        and ci.code_hash = encode(extensions.digest(${code}, 'sha256'), 'hex')
      order by o.name`;
    return rows.map((row) => row.name);
  });

/**
 * Deletes the application's files through the local Storage API (a SQL delete is
 * refused: it would leave the file behind). Run before deleteSeededInvite.
 */
export async function deleteApplicationFiles(code: string, stack: { url: string; secretKey: string }): Promise<void> {
  const names = await applicationFiles(code);
  if (names.length === 0) return;
  const response = await fetch(`${stack.url}/storage/v1/object/proof-of-office`, {
    method: "DELETE",
    headers: { apikey: stack.secretKey, "content-type": "application/json" },
    body: JSON.stringify({ prefixes: names }),
  });
  if (!response.ok) throw new Error(`deleteApplicationFiles: Storage answered ${response.status}`);
}

/**
 * Makes the application's files look `hours` old (slice 2.2.3: the 23-hour rule),
 * in Storage (the cleanup's and the send's clock) and in the document rows (My
 * application's). Local stack only.
 */
export const ageApplicationFiles = (code: string, hours: number) =>
  withDb(async (sql) => {
    await sql`update storage.objects o set created_at = now() - ${hours} * interval '1 hour'
              from public.captain_applications a
              join public.captain_invites ci on ci.id = a.invite_id
              where o.bucket_id = 'proof-of-office' and a.id::text = split_part(o.name, '/', 1)
                and ci.code_hash = encode(extensions.digest(${code}, 'sha256'), 'hex')`;
    await sql`update public.application_documents d set created_at = now() - ${hours} * interval '1 hour'
              from public.captain_applications a
              join public.captain_invites ci on ci.id = a.invite_id
              where d.application_id = a.id
                and ci.code_hash = encode(extensions.digest(${code}, 'sha256'), 'hex')`;
  });

/** A tiny real JPEG's first bytes (enough for the first-bytes check) and a PNG's. */
export const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1]);

export type SentApplication = SeededInvite & { barangayId: string; applicationId: string; email: string };

/**
 * An application sent for checking (slice 2.3.1), as the join leaves it: a used invite,
 * the applicant's user, status awaiting_check with the attestation, and two files in the
 * local proof-of-office bucket: the government ID (a JPEG, recorded as one) and the
 * certificate of proclamation recorded as a PDF whose bytes are a PNG (the first-bytes
 * check must refuse it). No oath. On a random real barangay, or the one named (e.g. the
 * test barangay, only from a test that runs alone: other specs use it). Local stack only.
 */
export async function seedSentApplication(
  stack: { url: string; secretKey: string },
  opts: { barangay?: string; email?: string } = {},
): Promise<SentApplication> {
  const email = opts.email ?? `applicant-${randomCode().toLowerCase()}@example.com`;
  const invite = await seedInvite({ status: "used", email, ...(opts.barangay && { barangay: opts.barangay }) });
  const seeded = await withDb(async (sql) => {
    const [row] = await sql<{ barangay_id: string; application_id: string }[]>`
      with inv as (
        select ci.id, ci.barangay_id from public.captain_invites ci where ci.created_by = ${invite.ownerId}
      ), applicant as (
        insert into public.users (display_name, status) values (${invite.fullName}, 'active') returning id
      ), app as (
        insert into public.captain_applications (invite_id, barangay_id, user_id, status, attested_at, submitted_at)
        select inv.id, inv.barangay_id, applicant.id, 'awaiting_check', now() - interval '2 minutes', now() - interval '1 minute'
        from inv, applicant returning id, barangay_id
      )
      select app.barangay_id, app.id as application_id from app`;
    return row!;
  });

  const files = [
    { kind: "id", ext: "jpg", recorded: "image/jpeg", bytes: JPEG_BYTES, upload: "image/jpeg" },
    { kind: "proclamation", ext: "pdf", recorded: "application/pdf", bytes: PNG_BYTES, upload: "image/png" },
  ];
  for (const f of files) {
    const path = `${seeded.application_id}/${f.kind}-${crypto.randomUUID()}.${f.ext}`;
    const response = await fetch(`${stack.url}/storage/v1/object/proof-of-office/${path}`, {
      method: "POST",
      headers: { apikey: stack.secretKey, authorization: `Bearer ${stack.secretKey}`, "content-type": f.upload },
      body: f.bytes,
    });
    if (!response.ok) throw new Error(`seedSentApplication: Storage answered ${response.status}`);
    await withDb((sql) => sql`
      insert into public.application_documents (application_id, kind, storage_path, mime_type, size_bytes)
      values (${seeded.application_id}, ${f.kind}::public.proof_document_kind, ${path}, ${f.recorded}, ${f.bytes.length})`);
  }
  return { ...invite, email, barangayId: seeded.barangay_id, applicationId: seeded.application_id };
}

/** Removes a seeded sent application: its files, rows and invite. */
export async function deleteSentApplication(app: SentApplication | undefined, stack: { url: string; secretKey: string }): Promise<void> {
  if (!app) return;
  await deleteApplicationFiles(app.code, stack);
  await deleteSeededInvite(app);
}
