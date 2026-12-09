# Accounts setup — SkillsPinas next to another project

How to set up SkillsPinas in the same Clerk, Supabase and Vercel accounts as another project, fully separated: its own users, keys, settings and bills. Checked against the Clerk, Supabase and Vercel docs on 2026-12-09.

**Golden rules**
1. **One SkillsPinas container per service**: a Clerk *application*, a Supabase *organisation + project*, a Vercel *project*. Never reuse the other project's.
2. **Every name starts with `skillspinas`**, so a key's origin is obvious in every dashboard and password manager.
3. **You paste secret keys yourself** into `.env.local`, Vercel or GitHub. Never paste a secret key into the chat. Publishable keys and project URLs are public by design and fine to share.
4. **Before using a key, check it belongs to SkillsPinas.** Clerk: the Frontend API domain on the SkillsPinas API keys page must match `supabase/config.toml` and Supabase's third-party auth entry. Supabase: the project ref in the URL must match `SUPABASE_PROJECT_ID`.

When to do each step: Vercel before story 0.1, Supabase before story 1.1, Clerk before story 1.3. It's fine to do all of them now.

---

## 1. Vercel (before story 0.1)

What separates the projects: each Vercel **project** has its own Git repo link, environment variables, domains and deployments. On Hobby, all your projects sit under your personal account (separate teams need Pro).

1. Sign in at vercel.com with the GitHub account **`rad-code05`** (the repo owner).
2. **Add New… → Project → Import** `rad-code05/SkillsPinas`. If the repo isn't listed, use "Adjust GitHub App Permissions" and give the Vercel app access to **only this repo** (not "All repositories").
3. Project name: **`skillspinas`**. Framework: Next.js (auto-detected). Root directory: `./`. Leave the build settings at their defaults.
4. **Don't add environment variables yet.** Each story adds the ones it needs (list in `docs/phases/phase-1.md` → "Where secrets live"), always scoped to the right environments (Production / Preview / Development).
5. Deploy. The first deploy from `main` is fine; story 0.1 then adds `vercel.json` (`regions: ["sin1"]`) and checks the preview links on PRs.
6. Tell Claude the project is created. The function region and preview protection are handled in stories 0.1 and 0.3.

## 2. Supabase (before story 1.1)

What separates the projects: an **organisation** holds projects, members and the billing plan, and every project in an organisation is on that organisation's plan. A separate organisation lets SkillsPinas go Pro (backups, no pausing) at the pilot without changing the other project.

> **Free limit:** 2 active free projects in total, counted across all organisations where you're Owner or Admin. Paused projects don't count. If your other project already uses 2, pause one or pick a paid plan for SkillsPinas. Tell Claude before you upgrade anything.

1. Sign in at supabase.com/dashboard.
2. Organisation dropdown (top left) → **New organisation**: name **`SkillsPinas`**, type Personal (or Company), plan **Free**.
3. In that organisation: **New project**
   - Name: **`skillspinas-dev`**
   - Database password: use **Generate**, then save it in your password manager as "SkillsPinas — Supabase dev DB password". It becomes the GitHub secret `SUPABASE_DB_PASSWORD`.
   - Region: **Southeast Asia (Singapore)**
   - Keep the default security options, including the automatic RLS/data API settings. Claude will review them in story 1.1.
4. When it's ready, note the **project ref** (the id in the dashboard URL, also under Project Settings → General). It is not a secret; share it with Claude.
5. Create a **personal access token** for CI: Account (avatar) → Access Tokens → **Generate new token**, named `skillspinas-github-ci`. Don't paste it in the chat; story 1.1 tells you the exact `gh secret set` command to run.
6. **Don't create tables in the dashboard.** All schema changes go through migrations (CLAUDE.md rule).
7. Free projects pause after about a week without database activity. If the dev project pauses, restore it from the dashboard; it doesn't count against the limit while paused.

Local work runs in Docker (`supabase start`) and never touches the hosted project. `supabase link --project-ref <ref>` is saved per repo folder, so your other project's folder stays linked to its own Supabase project.

## 3. Clerk (before story 1.3)

What separates the projects: each Clerk **application** has its own users, sign-in settings and keys. Its development and production instances are separate again (users aren't shared). A SkillsPinas application can never see your other project's users.

1. Sign in at dashboard.clerk.com with your existing account.
2. Check the **workspace** switcher (top left). Creating the app in the same workspace as your other project is fine. If you may later want to give a co-founder or investor access to SkillsPinas only, create a separate workspace `SkillsPinas` first and put the app there.
3. **Create application**: name **`SkillsPinas`**.
   - Sign-in options on the creation screen: tick **Email** only, plus password. Leave phone and social logins off; phone/SMS is added in Phase 2.
4. A new application starts with a **development instance** only. Stay on it. Don't create the production instance; that happens at pilot readiness, with the Pro plan.
5. Settings in the development instance:
   - **User & authentication → Email, phone, username**: email address on (used to sign in), **password** on. Phone number off for now.
   - **User & authentication → Multi-factor**: turn on **Authenticator application** and **Backup codes**, leave **SMS verification code** off for now, and turn on **Require multi-factor authentication**. Save.
   - **Restrictions → Sign-up mode**: **Restricted**, so nobody can sign up by themselves. Admins are created by our bootstrap script.
   - **Integrations / Connect with Supabase** (dashboard.clerk.com/setup/supabase): **activate** it for this instance. This adds the `role: authenticated` claim to SkillsPinas session tokens. Copy the **Clerk domain** it shows (ends in `.clerk.accounts.dev`).
6. In **Supabase** (`skillspinas-dev`): Authentication → **Third-party Auth** → Add provider → **Clerk** → paste that Clerk domain.
7. **API keys** page (Configure → API keys) of the SkillsPinas development instance:
   - The **publishable key** (`pk_test_…`) is public; share it with Claude or paste it into `.env.local`.
   - Put the **secret key** (`sk_test_…`) into `.env.local` yourself. Story 1.3 gives the exact Vercel and GitHub steps.
8. Check the keys before first use: the Frontend API domain on this page must be the same domain you pasted into Supabase in step 6. If it matches your other project's domain, you're in the wrong app.

**Running both projects on localhost:** cookies on `localhost` are shared between ports. Clerk development sessions from your other app can get in the way, so run them in different browser profiles (or one in a private window) when both are open. SkillsPinas runs on port 3000 by default.

## 4. GitHub

Nothing new to create: the repo `rad-code05/SkillsPinas` already exists. CI secrets are **repository secrets** (Settings → Secrets and variables → Actions), so they're separate from your other project's repo. Set them from the terminal with `gh secret set <NAME> --repo rad-code05/SkillsPinas`; it asks for the value, so it never lands in your shell history or the chat.

## 5. Checklist to hand back to Claude

- [ ] Vercel project `skillspinas` imported (repo access limited to SkillsPinas)
- [ ] Supabase organisation `SkillsPinas` + project `skillspinas-dev` (Singapore); project ref shared; DB password in password manager; access token created (not shared)
- [ ] Clerk application `SkillsPinas` (development instance): email + password, authenticator + backup codes, Require MFA, sign-up Restricted, Connect with Supabase activated
- [ ] Supabase third-party auth → Clerk domain added, and it matches the SkillsPinas API keys page
- [ ] Clerk publishable key shared; secret key in `.env.local` only
