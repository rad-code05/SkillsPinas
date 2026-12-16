# SkillsPinas — project notes

SkillsPinas helps residents find skilled workers near them. Workers belong to a home barangay and are cleared by that barangay's captain (or one of up to two representative approvers).

## Where the design lives

- Design canvas: **SkillsPinas prototype** — https://claude.ai/artifact/3PjVBhkeM4azvC14mV38gW
- Artifact slug: `135ed2ba-0420-4d67-89bf-d5e8177b3a3f`
- Built in a Claude session that was lost; recovered 2026-12-07.
- 89 artboards: 47 desktop screens (1440 px wide; 3 of them are shared parts, plus a phone-screens overview) and 42 mobile screens (360–440 px).
- Each screen is a file `project/<Name>.dc.html` on the canvas. Mobile versions are `project/m-<Name>.dc.html`.
- The layout and screen titles are in `project/canvas.json`.

To pick up in a new Claude Code session: "read the SkillsPinas canvas" (Claude uses the artifacts tools: `list_files`, then `read_file` on `project/canvas.json` and the screens).

## Theme status (2026-12-08)

A new "Dusk" theme was approved on 3 new artboards at the top of the canvas (row "0 · Theme sample": `ThemeDusk`, `m-ThemeDusk`, `Logo`). Every screen on the canvas (desktop and phone frames) was restyled to Dusk on 2026-12-08; content and flows are unchanged. Theme rules: CLAUDE.md → "Design: Dusk theme".

## Roles

| Role | How they get in | What they can see |
|---|---|---|
| Resident | Signs up with a mobile number and SMS code | Public pages, their own posts, messages |
| Skilled worker | Signs up and picks an open home barangay, then registers | Job board for their barangay, nearby, or within a radius |
| Barangay captain | Invite code, proof of office, two-step login | Their own barangay only |
| Representative approver (up to 2 per barangay; Phase 3) | Invite from the admin (captain notified), two-step login | Approves or returns workers in their barangay only |
| Mayor | Invite code, proof of office, two-step login | Every barangay, captain, worker and skill in their city |
| Admin | Log in only (no sign-up), authenticator app required | Everything; invites officials, activates barangays |

## Workflows

### 1. Start (everyone)
1. Log in (`Auth`) or Sign up and choose a role (`SignUp`).
2. Two-step: enter the SMS code (`Verify`); set up the method and backup codes (`TwoFactor`).
3. Forgot password or lost the two-step phone → Recovery (`Recover`).

### 2. Public pages (anyone)
Home (`Main`) → Skills directory (`Skills`) or Browse by place (`Places`) → Province (`Province`) → City (`City`, plus the mayor's page `MayorPage`) → Barangay (`Barangay`: top 3 workers of the month, officials, projects, top 10 skills) → Worker profile with work and reviews (`Profile`).

### 3. Resident — find help and hire
1. Sign up with a mobile number and code (`JoinResident`).
2. Get help (`GetHelp`): search by photo (AI works out the skill) or by skill; see the nearest workers on a map.
3. Or post an issue (`PostIssue`): AI fills in the post; the resident sets a radius or area.
4. Workers send offers → My posts (`MyPosts`): compare offers, book one, mark it done, leave a review.
5. Throughout: Messages, Notifications, Resident profile, Settings (security and two-step, devices, location and radius). The AI helper (`Assistant`) appears on every screen.

### 4. Skilled worker — get cleared and win jobs
1. Sign up and pick an open home barangay (`JoinWorker`).
2. Register skills and documents (`Register`).
3. The captain reviews it. If it comes back, the worker sees the reasons and fixes them (`Application`).
4. Once cleared: Worker home (`WorkerHome`: schedule, offers, availability).
5. Job board (`JobsNear`: my barangay / nearby / radius) → Job details → send an offer with a quote (`JobDetail`).

### 5. Barangay captain — run their barangay
1. Join with an invite code, proof of office and two-step login (`JoinCaptain`).
2. Once the admin activates the barangay, set it up (`BarangaySetup`).
3. Review worker applications: approve, or return them with reasons (`Captain`).
4. Watch job posts in the barangay (`CaptainJobs`).
5. Manage the worker roster: renew, or suspend with a reason (`CaptainRoster`).
6. Captain profile (`CaptainProfile`).

### 6. Mayor — oversee the city
1. Join with an invite code, proof of office and two-step login (`JoinMayor`).
2. City desk (`MayorDesk`): all barangays, workers and skills, captains.
3. Public mayor page with achievements and projects (`MayorPage`).

### 7. Admin — run the platform
1. Log in only, authenticator required (`AdminLogin`).
2. Platform overview (`Admin`).
3. Invite and verify captains and mayors (`AdminInvites`).
4. Activate barangays, with reasons (`AdminBarangays`).
5. Reports at national, province, city and barangay level (`Reports`).
6. Moderation: user reports and posts the AI flags (`Moderation`).
7. Admin profile: roles, permissions and people (`AdminProfile`).

### How the roles connect
Admin invites a captain → the admin checks the documents and activates the barangay (one gate) → the captain sets it up → workers pick that barangay and register → the captain clears them → residents post issues → workers send offers → the resident books one, marks it done and leaves a review → the review shows on the worker profile and counts toward the barangay's "top workers of the month".

## Shared parts
- `Header`: top bar on public and resident screens
- `AdminBar`: bar on admin screens
- `Join`: the sign-in part used by the 5 role sign-up screens
- `Assistant`: the AI helper panel
