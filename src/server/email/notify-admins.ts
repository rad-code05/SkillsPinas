import { z } from "zod";
import { adminApplicationEmail } from "./admin-application";
import type { EmailSender } from "./types";

// Who gets the admins' notices (decision 2026-12-20, slice 2.2.3): one shared
// address in ADMIN_NOTIFY_EMAIL. Our database holds no emails (they live in the
// sign-in provider), and an applicant's session must not learn who the admins are;
// with one or two admins a shared inbox is enough. Locally and in CI the email goes
// to the fake outbox like every other.

type Env = Record<string, string | undefined>;

/** The address from ADMIN_NOTIFY_EMAIL, or null when it is missing or not an email. */
export function adminNotifyAddress(env: Env): string | null {
  const parsed = z.string().trim().pipe(z.email().max(254)).safeParse(env.ADMIN_NOTIFY_EMAIL);
  return parsed.success ? parsed.data : null;
}

export type ApplicationNotice = { applicationId: string; barangay: string; city: string; sentAt: string };

/** "New application to check": true when the email went out. Never throws. */
export async function notifyAdminsOfApplication(
  notice: ApplicationNotice,
  deps: { sender: EmailSender; env: Env; baseUrl: string; log: (message: string, detail: Record<string, string>) => void },
): Promise<boolean> {
  const to = adminNotifyAddress(deps.env);
  if (!to) {
    deps.log("email: admin notice not sent", { code: "admin_notify_email_missing" });
    return false;
  }
  let message;
  try {
    // The admins' console is in English for now.
    message = adminApplicationEmail({ locale: "en", barangay: notice.barangay, city: notice.city, signInUrl: `${deps.baseUrl}/en/admin/login` });
  } catch (err) {
    deps.log("email: admin notice not sent", { code: err instanceof Error ? err.name : "render_failed" });
    return false;
  }
  const result = await deps.sender.send({
    to,
    ...message,
    // One per send of an application: a retry of the same send never emails twice.
    idempotencyKey: `application-sent/${notice.applicationId}/${notice.sentAt}`,
  });
  if (!result.ok) deps.log("email: admin notice not sent", { code: result.code });
  return result.ok;
}
