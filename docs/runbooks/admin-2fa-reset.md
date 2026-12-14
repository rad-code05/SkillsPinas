# Runbook: reset another admin's 2-step login

**Use this when** an admin (here "A") has lost their authenticator app (lost or reset phone) and has no backup code left.
**Who does it:** another admin (here "B") who can open the Clerk dashboard. Admins can't reset their own 2-step login.
**Time:** about 15 minutes, plus the video call.

If A still has a backup code, they don't need this: they log in with email and password, choose "Use a backup code instead", and then ask for this reset so they can set up a new authenticator.

> Tested on 2026-12-14 (slice 1.5.1) with a throwaway `+clerk_test` admin in the Clerk dashboard: after steps 3 and 4, Clerk reported no authenticator, no backup codes, 2-step off and no active session; the sign-in in step 5 is covered by the e2e tests. Steps 3 and 4 name the result to check rather than menu labels, which Clerk may rename.

## 1. Check it's really A (video call)

1. Call A yourself, on a video call, using contact details you already had for them. Don't use a number, link or address given in the request: an attacker writes the request too.
2. See A's face and confirm you know them. Ask something only A would know from working with you.
3. **Never reset on email or chat alone,** even from A's usual address: a mailbox can be taken over, and a password reset already only needs the mailbox.
4. If anything feels wrong, stop. A can wait; a wrong reset hands over the admin console.

## 2. Find A's account in Clerk

1. Sign in to the [Clerk dashboard](https://dashboard.clerk.com) with your own account (it must have 2-step on).
2. Open the SkillsPinas application and the right instance: **Production** once the pilot is live (**Development** until then).
3. **Users** → search A's work email → open A.

## 3. Remove A's authenticator and backup codes

On A's page, section **Two step verifications** (it lists "Authenticator app" and "Backup codes"):

1. Open the **Authenticator app** row's menu and remove it.
2. Clerk also removes the backup codes when no other 2-step method is left. If **Backup codes** is still listed, remove it the same way.
3. The section must now show **None**.

## 4. Sign A out everywhere

Section **Devices** lists every browser where A is signed in.

1. Open each device row's menu and sign it out (end its session).
2. The section must now show **None** (no **Active** device).

(Removing the authenticator already blocks the console: the next page A opens ends that session. Signing out closes it at once, including on a lost phone.)

## 5. A sets up 2-step again

Tell A, on the call:

1. Go to the admin log in (`/en/admin/login`, or `/tl/…`, `/ceb/…`) and log in with email and password.
2. On a device Clerk doesn't know yet, enter the 6-digit code from the email.
3. Set up the authenticator app (QR code), enter its code, and **save the new backup codes** somewhere safe and offline. The old ones no longer work.
4. If the page then says "Your authenticator is set up. Log in again with a code from it.", log in once more with the password and a code from the app. (Clerk doesn't count the setup as a 2-step sign-in on a device it already trusts.)
5. A reaches the admin console.

If A's phone was **stolen** (not just lost or broken), A should also change their password ("Forgot?" on the log in). The thief may have the authenticator but not the password.

## 6. Check

- A's user page: **Two step verifications** lists "Authenticator app" and "Backup codes" again.
- A confirms they're in the console.

## 7. Record it

Write one entry in the admin reset log (kept outside the code repository, with the team's other admin records):

| When | Done by | For | How identity was checked | Notes |
|---|---|---|---|---|
| 2026-12-14 14:30 PHT | B (initials) | A (initials) | Video call, known contact | Lost phone |

Don't put names, emails, phone numbers or screenshots in the repository, tickets or chat. Initials and the time are enough to match the entry with Clerk's own record.

## Special cases

**Only one admin left.** That admin can't be reset by anyone else, and must not reset themselves. Before anything else, add a second admin (`npm run admin:create`, see [docs/setup/accounts.md](../setup/accounts.md) "Admin accounts"). SkillsPinas always keeps at least two admins (decision 2026-12-09).

**Both admins lost their authenticator.**
1. Use a saved backup code: each admin keeps theirs offline (password manager or printed, not on the same phone).
2. With no backup code left: a member of the Clerk dashboard who is not one of the two admins resets one admin, after the video call in step 1; that admin then resets the other.
3. Last resort: Clerk support, for access to the Clerk dashboard account itself. Expect identity checks and delay.

**Clerk dashboard access.** The dashboard can reset anyone's 2-step login, so it is more powerful than the admin console. Keep its members few, each with 2-step on, and remove members who leave.

## For developers

- The app refuses an admin with no authenticator (`requireRole()`, reason `no-authenticator`) and ends that session; the next sign-in runs the first-sign-in setup (story 1.3) because Clerk requires 2-step for every user.
- e2e: `e2e/admin-lost-authenticator.spec.ts` removes the authenticator through the Clerk Backend API (`users.deleteUserTOTP`, the same as step 3) and checks all of the above.
- Guidance shown to admins: "Lost my authenticator" on `/{locale}/admin/recover?tab=authenticator`.
