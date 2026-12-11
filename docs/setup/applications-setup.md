# Applications setup — new project in shared accounts

A reusable playbook for setting up a **new project** in the same GitHub, Vercel, Supabase, Clerk (and later Resend, Anthropic, Sentry) accounts as your other projects, kept fully separate: its own users, keys, settings and bills.

Replace `<project>` with the project's short lowercase name (e.g. `skillspinas`) and `<Project>` with its display name. SkillsPinas's own filled-in choices are in [accounts.md](accounts.md).

Checked against each service's docs on 2026-12-09. Dashboards get renamed now and then: if a menu name doesn't match, look for the closest one, and tell your developer so they can update this file.

---

## 0. Rules for every project

1. **One container per service per project.** Never reuse another project's app, database, Vercel project or API key.

   | Service | The separate container |
   |---|---|
   | GitHub | repository |
   | Vercel | project |
   | Supabase | organisation + project(s) |
   | Clerk | application (+ workspace if others need access) |
   | Resend | domain + API key |
   | Anthropic | workspace + API key |
   | Sentry | project |
2. **Name everything `<project>-…`** (`<project>-dev`, `<project>-github-ci`), so a key's origin is obvious in dashboards, password managers and invoices.
3. **Development first, production later.** Start with free development instances and projects; create production ones (and paid plans) only when real users are coming.
4. **Secrets never go in the repo or the chat.** You paste them yourself into `.env.local` (git-ignored), Vercel environment variables or GitHub Actions secrets (`gh secret set NAME --repo <owner>/<repo>`, which asks for the value). Public values (publishable keys, project URLs, project refs) are fine to share.
5. **Password manager entry per secret**, named `<Project> — <service> — <what>`.
6. **Least access.** Give a service's GitHub app access to *only this repo*, and give team members access to *only this project's* container.
7. **Keep a record.** Write the project's choices (names, regions, settings) in the project's own `docs/setup/accounts.md`.

---

## 1. GitHub (repository)

1. Create the repo under the right account or organisation. If the repo is public, add no licence unless you decide on one (no licence = all rights reserved).
2. Settings → General: allow **squash merge** only and turn on **automatically delete head branches**.
3. Settings → Branches (or Rules): protect `main`. Require a PR, require the CI checks, block force-push and deletion. Branch protection on **private** repos needs GitHub Pro (or a paid organisation).
4. Settings → Secrets and variables → Actions: repository secrets live here. They are separate per repo.
5. Commit with the GitHub **noreply** email if the repo is public, so no personal email gets published.

## 2. Vercel (hosting)

What separates projects: each Vercel **project** has its own Git link, environment variables, domains, deployments and protection settings. On the free **Hobby** plan, all projects live under your personal account. Separate teams need Pro. Hobby is for non-commercial use: move to Pro before the project is a business in use.

**Import the repo**
1. Sign in at vercel.com with the GitHub account that owns the repo.
2. Check the team/account switcher (top left) shows the account you want the project under.
3. **Add New… → Project** (some dashboards show **Create New → Project**).
4. Under "Import Git Repository", pick the GitHub account. If the repo isn't listed: **Adjust GitHub App Permissions** → on GitHub choose **Only select repositories** → add this repo only → Save. Don't choose "All repositories".
5. **Import** the repo. On the "Configure Project" screen:
   - **Project name:** `<project>` (also the start of the preview URLs).
   - **Framework preset:** auto-detected (e.g. Next.js). Leave it.
   - **Root directory:** `./`, unless the app is in a subfolder.
   - **Build and output settings:** leave the defaults. The repo's `package.json` scripts are used.
   - **Environment variables:** leave empty for now. Add each one when the feature that needs it is built (see "Environment variables" below).
6. **Deploy.** The first production deploy comes from the default branch (`main`). From then on:
   - every push to a PR branch → a **preview deployment** with its own URL, posted on the PR by the Vercel bot;
   - every merge to `main` → a **production deployment**.

**Project settings to check after the first deploy** (Project → Settings, except Deployment Protection, which is under Project → Security). Dashboards move menus often: if a path here doesn't match, ask Vercel MCP (`https://mcp.vercel.com`; the documented per-project address returned HTTP 410 in 2026-12) or search Vercel's docs, and fix this file.
7. **Functions → Function region:** pick the region closest to your users. The repo's `vercel.json` `"regions": ["<id>"]` overrides this setting, so keep the region in `vercel.json` to have it version-controlled. Hobby = one region.
8. **Build and Deployment → Node.js version:** match the project's Node major version. A specific major in `package.json` `"engines": { "node": "24.x" }` overrides this setting. Avoid open ranges like `>=24`, which let Vercel pick a newer major. Point CI at the same field (`actions/setup-node` with `node-version-file: package.json`) so CI and Vercel never test different majors, and set the dashboard value to match.
9. **Deployment Protection** (as of 2026-12, per a dashboard screenshot, it sits under the project's **Security** sidebar → Access → Deployment Protection, not under Settings): new projects start with **Standard Protection + Vercel Authentication**: preview URLs need a Vercel login with access to the project, and production stays public. Keep it that way. If an automated tool (e.g. a ZAP security scan) must reach previews, scroll to **Protection Bypass for Automation** → **Create**, give it a label naming the tool, copy the secret and store it as a GitHub secret (`VERCEL_AUTOMATION_BYPASS_SECRET`; tools send it as the `x-vercel-protection-bypass` header). Never turn protection off. To run a GitHub workflow after a deploy, prefer Vercel's `repository_dispatch` events (`vercel.deployment.success`, deployment URL in `github.event.client_payload.url`), which Vercel recommends over `deployment_status` (that one only fires if Project → Settings → Git → "deployment_status Events" is on). Dispatch workflows run from the default branch only. Before sending a bypass secret to a deployment, check it is a preview of your project whose commit is the head of a branch in your repo, so a fork deployment never receives it.
10. **Git → `repository_dispatch` Events:** turn it **on** if any GitHub workflow should run after a deploy (for example a ZAP scan or tests against the preview). It was **off** for SkillsPinas (and so was `deployment_status` Events), so check it; while off, Vercel sends nothing and the workflow never starts.
11. **Git → Git fork protection:** keep it on, so PRs from forks can't use your secrets. This matters for public repos.
12. **Domains:** add a custom domain only at launch. Until then the `<project>.vercel.app` domain is fine.

**Environment variables** (Project → Settings → Environment Variables)
- Each variable is set for one or more environments: **Production**, **Preview**, **Development**.
- Use **development** keys (Clerk dev instance, dev database) for **Preview** and **Development**. Use **production** keys for **Production** only, once they exist; until then Production gets the development keys too (otherwise the production build fails).
- The **Add Environment Variable** panel asks for a **Type** (seen 2026-12-11): **Secret** (can't be revealed after saving) for secret keys and tokens; **Config** (readable later) for non-secret values. Names starting with `NEXT_PUBLIC_` are sent to the browser, so they are always **Config** (Vercel warns if you pick Secret) and must never hold a secret.
- The **Environments** dropdown starts at Production only: tick every environment the variable needs.
- Changing a variable affects **new** deployments only. Redeploy to apply it.

**Local link (optional, for the Vercel CLI):** `vercel link` in the repo folder links that folder to this project only (saved in `.vercel/`, which is git-ignored). Other projects' folders stay linked to their own projects.

## 3. Supabase (database and file storage)

What separates projects: an **organisation** holds projects, members and the **billing plan**, and every project in an organisation is on that organisation's plan. One organisation per product lets each product change plan on its own.

> **Free limit:** 2 active free projects in total, counted across every organisation where you are Owner or Admin. Paused projects don't count. Free projects pause after about a week with little database activity; restore them from the dashboard.

1. supabase.com/dashboard → organisation dropdown → **New organisation**: `<Project>`, plan **Free** (until production).
2. **New project** in that organisation:
   - Name: `<project>-dev` (later `<project>-prod`).
   - Database password: **Generate** and save it in the password manager.
   - Region: closest to your users and to your Vercel function region (e.g. Singapore with Vercel `sin1`).
   - Region: the form may only offer a broad area (e.g. "Asia-Pacific"); click **Need a specific region?** to pick the exact one.
   - **GitHub (optional):** don't connect it if migrations are applied by your own CI; two deploy paths clash.
   - **Data access** (as of 2026-12): **Enable Data API** on (supabase-js needs it); **Grant API access to new tables automatically** **off** (Supabase recommends it: tables are reachable only after a migration grants access); **Enable RLS on new tables automatically** on.
3. Note the **project ref** (in the dashboard URL; also Project Settings → General). It is not a secret.
4. **API keys** (Project Settings → API Keys): the **publishable** key is public (it goes in `NEXT_PUBLIC_…`; row-level security protects the data). The **secret** key bypasses row-level security: keep it out of the browser, and out of Vercel unless a server feature truly needs it.
5. For CI, create a **scoped personal access token** (avatar → Access Tokens, or `supabase.com/dashboard/account/tokens`; scoped is the default since 2026-10, avoid "legacy"): resource access **Project** → the dev project; permissions **Read only** on **Project settings**, **API keys**, **API key secrets** and **Connection pooling** (in the Database group; `supabase link` needs it to save the IPv4 pooler address, because GitHub runners have no IPv6 and the direct database host is IPv6-only), everything else **No access**; set an expiry and a renewal reminder. `supabase db push` connects with the DB password, so the token needs no database permission. Put the token, DB password and project ref in `.env.local`, then copy them to GitHub secrets (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID`), e.g. with a helper like SkillsPinas's `scripts/push-ci-secrets.sh`. Put deploy secrets in a **GitHub Environment** whose deployment branch rule allows only `main` (Settings → Environments), not in repository secrets: any branch's workflow can read repository secrets. Then remove the DB password from `.env.local`, since the CLI reads that file.
6. **Schema only through migrations** (Supabase CLI), never by hand in the dashboard. Local work runs in Docker (`supabase start`). `supabase link --project-ref <ref>` is saved per repo folder. CLI 3 notes: config is `supabase/config.jsonc`; commands target the **local** stack unless you pass `--remote`; the CLI also reads `.env.local`. If another project's local stack runs on the same machine, give this one its own ports in `config.jsonc` (SkillsPinas uses 553xx).
7. If sign-in is handled by Clerk: Authentication → Sign In / Providers → **Third-Party Auth** tab → **Add provider** → **Clerk**, with the Clerk domain from step 4.6 of the Clerk section below.

## 4. Clerk (sign-in)

What separates projects: each Clerk **application** has its own users, sign-in settings and API keys. Its **development** and **production** instances are separate again (users aren't shared). A **workspace** groups applications and their members. Use a separate workspace when people who should only see this project need dashboard access.

1. dashboard.clerk.com → check the **workspace** switcher (top left). Create a new workspace `<Project>` if needed.
2. **Create application**: name `<Project>`. On the creation screen, tick only the sign-in options you need now; more can be added later.
3. A new application has a **development instance** only. All paid features (e.g. multi-factor) are free there. Create the **production instance** only at launch: it needs your domain and, for paid features, the Pro plan.
4. Configure the development instance:
   1. **User & authentication** page (dashboard.clerk.com/~/user-authentication/user-and-authentication): which identifiers people sign up and sign in with; the **Password** tab turns on passwords. **Device Trust** (on by default; Protect → Sign-in security) asks for an emailed code at a password sign-in on a new device while the user has no MFA: custom sign-in flows must handle the `needs_client_trust` status.
   2. **Multi-factor** page (dashboard.clerk.com/~/user-authentication/multi-factor): turn on the methods (authenticator app, SMS, backup codes). **Require multi-factor authentication** forces every user to set one up before their session becomes active.
   3. **Access mode** page (dashboard.clerk.com/~/user-authentication/access-mode): **Invite-only** (formerly "Restricted") if nobody may sign up by themselves yet. Keep **Block email subaddresses** off if tests use `+clerk_test` emails.
   4. **Test mode** (development instance; instance **Settings** page, dashboard.clerk.com/~/instance-settings): turn it on if e2e tests sign in. Emails with `+clerk_test` (e.g. `jane+clerk_test@example.com`) get no real email and accept the code `424242`.
   5. **Customization / Session token:** add custom claims only if the app needs them.
   6. If using Supabase: **Connect with Supabase** (dashboard.clerk.com/setup/supabase) → pick the application and instance → activate. It adds the `role: authenticated` claim to session tokens. Copy the **Clerk domain** shown and add it in Supabase: Authentication → Sign In / Providers → **Third-Party Auth** → Add provider → Clerk (step 3.7 above).
5. **Clerk API keys:** Developer → API keys is a different feature (keys your users create; don't enable it). Use its banner link **View Clerk API keys**. The publishable key (`pk_test_…` in development) is public. Put the secret key (`sk_test_…`) in `.env.local`, Vercel and GitHub yourself.
6. **Check you're in the right app before using a key:** the **Frontend API** domain on the API keys page must match the domain you gave Supabase. If it matches another project's, you're in the wrong application.
7. **Several projects on `localhost`:** cookies on `localhost` are shared between ports, so development sessions of different Clerk apps can clash. Use one browser profile per project.

## 5. Later services (same pattern)

Add these when the project first needs them, not before.

| Service | Separate container | Notes |
|---|---|---|
| **Resend** (email) | A verified **sending domain** (or subdomain, e.g. `mail.<domain>`) and an **API key** named `<project>-…`, limited to sending from that domain | DNS records (SPF/DKIM) go on the project's own domain. |
| **Anthropic** (Claude API) | A **workspace** `<project>` in the Claude Console with its own API key and spend limit | Separate spend limits mean one project can't use up another's budget. Never call the API from the browser. |
| **Sentry** (errors) | A **project** `<project>` (its own DSN) | Turn off sending personal data; scrub phone numbers, IDs, addresses and message text. |
| **Map tiles** | An account or API key per project at the tile provider | Restrict the key to the project's domains. |

## 6. Checklist for a new project

- [ ] GitHub repo: squash merge only, auto-delete branches, `main` protected, noreply email if public
- [ ] Vercel project `<project>`: GitHub app limited to this repo, Node major pinned, region set in `vercel.json`, Standard Protection on, fork protection on
- [ ] Supabase organisation `<Project>` + project `<project>-dev` (region next to Vercel); DB password and access token in the password manager; free-project limit checked
- [ ] Clerk application `<Project>` (development instance), workspace chosen, sign-in and MFA settings set, Supabase connection activated, Frontend API domain matches Supabase
- [ ] Secrets only in `.env.local`, Vercel env vars and GitHub secrets; a password-manager entry for each
- [ ] The project's own `docs/setup/accounts.md` records its names, regions and settings
