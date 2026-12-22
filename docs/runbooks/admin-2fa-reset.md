# Runbook: reset another admin's 2-step login

**Use this when** an admin (here "A") has lost their authenticator app (lost or reset phone) and has no backup code left. **For a captain** (slice 2.2.6: the captains' "Lost my authenticator" tells them to contact SkillsPinas), use the same steps with the changes in "A captain" under Special cases.
**Who does it:** another admin (here "B") who can open the Clerk dashboard. Admins can't reset their own 2-step login.
**Time:** about 15 minutes, plus the video call.

If A still has a backup code, they don't need this: they log in with email and password, choose "Use a backup code instead", and then ask for this reset so they can set up a new authenticator.

> Steps 2 and 6 changed on 2026-12-22 (slice 2.2.6): the dashboard's "set a new password" in step 2 isn't tested yet (follow-up). Tested on 2026-12-14 (slice 1.5.1) with a throwaway `+clerk_test` admin in the Clerk dashboard: after steps 4 and 5, Clerk reported no authenticator, no backup codes, 2-step off and no active session; the sign-in in step 6 is covered by the e2e tests. Steps 4 and 5 name the result to check rather than menu labels, which Clerk may rename.

**Why this order.** Whoever has A's lost phone may also have A's saved password and a browser Clerk already trusts. Once the authenticator is removed, that browser goes straight to "set up an authenticator" with the password alone. So the password changes **first**, and A sets up the new authenticator **while still on the call**, before anyone else can.

## 1. Check it's really A (video call)

1. Call A yourself, on a video call, using contact details you already had for them. Don't use a number, link or address given in the request: an attacker writes the request too.
2. See A's face and confirm you know them. Ask something only A would know from working with you.
3. **Never reset on email or chat alone,** even from A's usual address: a mailbox can be taken over, and a password reset already only needs the mailbox.
4. If anything feels wrong, stop. A can wait; a wrong reset hands over the admin console.

Stay on the call until step 7.

## 2. Take away the old password

A can't do this themselves: a password reset on an account with 2-step on applies the new password only once the authenticator code (or a backup code) is accepted, and A has neither (checked 2026-12-22, slice 2.2.6; before that this step had A use **Forgot?**, which never changed the password).

1. Find A's account in Clerk (step 3).
2. Set a new password for A: long and random (a password manager's generator, 30 characters or more), not written down, not sent to anyone. Nobody needs to know it: A chooses their own in step 6.
3. Check that A's page shows the password as changed just now.

If A's mailbox may also be in someone else's hands (the mail app was on the lost phone), A first changes the mailbox password and signs out its other devices: step 6 goes through that mailbox.

## 3. Find A's account in Clerk

1. Sign in to the [Clerk dashboard](https://dashboard.clerk.com) with your own account (it must have 2-step on).
2. Open the SkillsPinas application and the right instance: **Production** once the pilot is live (**Development** until then).
3. **Users** → search A's work email → open A.

## 4. Sign A out everywhere

Section **Devices** lists every browser where A is signed in.

1. Open each device row's menu and sign it out (end its session).
2. The section must now show **None** (no **Active** device).

## 5. Remove A's authenticator and backup codes

On A's page, section **Two step verifications** (it lists "Authenticator app" and "Backup codes"):

1. Open the **Authenticator app** row's menu and remove it.
2. Clerk also removes the backup codes when no other 2-step method is left. If **Backup codes** is still listed, remove it the same way.
3. The section must now show **None**.

## 6. A sets up 2-step again, at once

On the call, right away:

1. On the admin log in (`/en/admin/login`, or `/tl/…`, `/ceb/…`), A chooses **Forgot?**, enters the work email, the emailed 6-digit code and a new password of their own (at least 15 characters, never used before). With no 2-step left, Clerk saves it at once and takes A straight to setting up an authenticator (e2e: `e2e/captain-recover.spec.ts`, an account without 2-step).
2. A sets up the authenticator app (QR code), enters its code, and **saves the new backup codes** somewhere safe and offline. The old ones no longer work.
3. If Clerk instead shows the log in, A logs in with the new password and, on a device Clerk doesn't know yet, the 6-digit code from the email, then sets up the authenticator as above.
4. If the page then says "Your authenticator is set up. Log in again with a code from it.", A logs in once more with the password and a code from the app. (Clerk doesn't count the setup as a 2-step sign-in on a device it already trusts.)
5. A reaches the admin console.

## 7. Check

- A's user page: **Two step verifications** lists "Authenticator app" and "Backup codes" again, and **Devices** shows only the device A is using on the call.
- **If an authenticator appears before A set one up, or a device you don't recognise: stop.** Someone else is in. Sign out every device, remove the authenticator again, and have A change the password again before trying once more.
- A confirms they're in the console.

## 8. Record it

Write one entry in the admin reset log (kept outside the code repository, with the team's other admin records):

| When | Done by | For | How identity was checked | Notes |
|---|---|---|---|---|
| 2026-12-14 14:30 PHT | B (initials) | A (initials) | Video call, known contact | Lost phone |

Don't put names, emails, phone numbers or screenshots in the repository, tickets or chat. Initials and the time are enough to match the entry with Clerk's own record.

## Special cases

**Only one admin left.** That admin can't be reset by anyone else, and must not reset themselves. Before anything else, add a second admin (`npm run admin:create`, see [docs/setup/accounts.md](../setup/accounts.md) "Admin accounts"). SkillsPinas always keeps at least two admins (decision 2026-12-09).

**Both admins lost their authenticator.**
1. Use a saved backup code: each admin keeps theirs offline (password manager or printed, not on the same phone).
2. With no backup code left: a member of the Clerk dashboard who is not one of the two admins resets one admin with this runbook (video call, password first); that admin then resets the other.
3. Last resort: Clerk support, for access to the Clerk dashboard account itself. Expect identity checks and delay.

**A captain.** Any admin does it; the steps are the same, except:
1. Step 1: you don't know the captain personally, and their invite email is the mailbox the request may come from, so the call alone proves nothing. Reset only if their application holds a government ID sent for checking (My application shows "Sent for checking" or later): call them using the email their invite was sent to (Invites → Sent invites), never a contact given in the request, and compare their face with that ID. **No ID on file** (the application wasn't sent yet; unsent files are deleted after 23 hours): don't reset the 2-step login. Confirm the person through a channel you don't get from the request (the barangay hall's or the city's official number, or DILG), then start their join again from the beginning. There is no tested procedure for that yet (their account and its email have to be removed before a new invite can be used: follow-up, planned in slice 2.3): until then, ask a developer. (Reviewer finding, slice 2.2.6.)
2. Step 6: the captain uses **Forgot?** on the sign-in page (`/en/sign-in`, or `/tl/…`, `/ceb/…`), not the admin log in, sets up the authenticator and saves the new backup codes; the sign-in then takes them to the join or to My application.
3. Step 8: "For" is the captain's initials and barangay.

**Clerk dashboard access.** The dashboard can reset anyone's 2-step login, so it is more powerful than the admin console. Keep its members few, each with 2-step on, and remove members who leave.

## For developers

- The app refuses an admin with no authenticator (`requireRole()`, reason `no-authenticator`) and ends that session; the next sign-in runs the first-sign-in setup (story 1.3) because Clerk requires 2-step for every user.
- e2e: `e2e/admin-lost-authenticator.spec.ts` removes the authenticator through the Clerk Backend API (`users.deleteUserTOTP`, the same as step 5) and checks all of the above.
- Guidance shown to admins: "Lost my authenticator" on `/{locale}/admin/recover?tab=authenticator`; to captains on `/{locale}/sign-in/recover?tab=authenticator` (same component, `LostAuthenticator`).
