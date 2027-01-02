# skillspinas.com and Resend (planned 4 January 2027, together; moved from 23 December)

Prepared 2026-12-17 from the Vercel connector (read-only: project `skills-pinas`, team `rad-3547`, which today has only `skills-pinas.vercel.app`) and Resend's docs (Context7). Re-check the menus on the day: the connector and docs can lag the dashboards. **Every write in Vercel needs the user's explicit go-ahead; Claude reads only.** The site stays on the Clerk development instance and the `skillspinas-dev` database until the go-live story.

## 1. Vercel → Domains (user clicks; ~5 min)

1. Open https://vercel.com/rad-3547/skills-pinas/settings/domains → **Add Domain** → `skillspinas.com`. Accept Vercel's suggestion to also add `www.skillspinas.com`, and pick one as primary with the other redirecting to it (recommended: `skillspinas.com` primary, `www` → 308 redirect).
2. Vercel then shows the DNS records each name needs. They are **project-specific values** (an A record for the apex, a CNAME for `www`), no longer one fixed IP for everyone: copy them from that page, not from old guides.

## 2. GoDaddy → DNS (user clicks)

Open https://dcc.godaddy.com/control/portfolio/skillspinas.com/settings → **DNS** → **DNS Records**. In GoDaddy's **Name** field, type the part before the domain (`@` for the apex, `www`, `send`, `resend._domainkey`, `_dmarc`).

| For | Type | Name | Value | Notes |
|---|---|---|---|---|
| Vercel (site) | A | `@` | from Vercel, step 1.2 | Delete GoDaddy's default "Parked" A record for `@` first: two A records for `@` break it. |
| Vercel (site) | CNAME | `www` | from Vercel, step 1.2 | Replace GoDaddy's default `www` CNAME. |
| Resend (DKIM) | TXT | `resend._domainkey` | from Resend, step 3 | Paste the value exactly. |
| Resend (SPF, bounces) | MX | `send` | `feedback-smtp.<region>.amazonses.com`, priority 10 | Only on `send`: doesn't touch mail for `@`. |
| Resend (SPF) | TXT | `send` | `v=spf1 include:amazonses.com ~all` | |
| DMARC (recommended) | TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:<an address you read>;` | Start with `p=none`; move to `p=quarantine` once reports show everything passing. Gmail and Yahoo expect a DMARC record. |

TTL: 600 (or GoDaddy's default). Propagation can take minutes to hours; Vercel and Resend both re-check on their own.

## 3. Resend → domain and region (user clicks)

1. Sign in at https://resend.com/domains → **Add Domain** → `skillspinas.com`.
2. **Region** (chosen once per domain, can't be changed later): **recommended Tokyo (`ap-northeast-1`)**, the closest of Resend's four regions (North Virginia, Ireland, São Paulo, Tokyo) to the Philippines. The MX value above then reads `feedback-smtp.ap-northeast-1.amazonses.com`. The lawyer question on processors outside the Philippines (open-questions, item 7) covers Resend too.
3. Copy the DKIM, SPF (MX + TXT) records into GoDaddy (step 2), then **Verify**. If it stays pending: `nslookup -type=TXT resend._domainkey.skillspinas.com` and `nslookup -type=TXT send.skillspinas.com`.
4. On the domain's page, keep **Click tracking off** (and Open tracking off). Click tracking rewrites links through Resend's servers, which would send the join link's `#code=…` to them and undo the reason the code sits after `#`.
5. Create an API key with **Sending access** for this domain only: https://resend.com/api-keys. Never paste it in chat.

## 4. Turn real email on (after the user's go-ahead for each Vercel write)

Vercel → https://vercel.com/rad-3547/skills-pinas/settings/environment-variables:

- `EMAIL_TRANSPORT=resend` (Production only, recommended: previews then keep failing every send; previews share the database with production).
- `RESEND_API_KEY` (sensitive, Production).
- `EMAIL_FROM=SkillsPinas <invites@skillspinas.com>`.
- `APP_URL=https://skillspinas.com` (Production), so links in emails use the real domain.
- `ADMIN_NOTIFY_EMAIL` (Production): the admins' shared inbox for "New worker to verify" (P.3 rewrites the notice; no caller until then). Not a secret. Unset, the notice is skipped and the log says `admin_notify_email_missing`.

Then redeploy production. Nothing in the app sends email between P.1.0 and P.2.1's helpdesk invite, so test the domain with a one-off send from Resend itself (its API with the key, from the user's own terminal; never through the chat) to an address the user reads; check it arrives, not in spam. P.2.1's invite is the first send from the app. Until this step, previews and production fail every send on purpose (`src/server/email/config.ts`).

## 5. Test delivery to the big free mailboxes

Workers, users and helpdesk members use Gmail, Yahoo Mail and Outlook / Hotmail as often as any office address, and these three filter mail from new domains hardest (they require SPF, DKIM and DMARC from senders, which sections 2 and 3 set up). After real email is on:

1. Send one test email each to a Gmail, a Yahoo and an Outlook address you control (the Resend test of section 4 until P.2.1; then a helpdesk invite, removed after).
2. Check each arrives in the **inbox**, not spam or "Other", within a few minutes; in Gmail, "Show original" should say `SPF: PASS`, `DKIM: PASS`, `DMARC: PASS`.
3. If one lands in spam: mark it "Not spam", check the DNS records in Resend's domain page, and wait a day (a new domain builds reputation slowly).

Until the domain has a sending history, the admin should tell each new helpdesk member to look in the spam folder if the email doesn't come within 10 minutes.
