# ubuntuAid-backend — CLAUDE.md

Strapi headless CMS + API for UbuntuAid. Serves the web app (`../ubuntuAid-application`),
the Strapi admin panel used by partner NGOs, and (Phase 3) Africa's Talking SMS/USSD/voice
webhooks. Versions: latest stable, Node 24 LTS — see "Versions policy" in `../CLAUDE.md`.
Workspace context and the plan: `../CLAUDE.md` and `../ROADMAP.md`.

## Status — read first
- `main` = **Strapi 4.24 on Node 18** (both end-of-life). Deployed on Render
  (`https://ubuntuaid-backend.onrender.com`). **Retired — don't install or run it locally.** The only allowed change is the
  permission fix in `.tmp/data.db`. Data moves to v5 via `scripts/migrate-v4.js` reading a backup copy.
- New work happens on branch **`strapi5`**: a fresh Strapi 5 app (latest 5.x) on Node 24 with the data
  model in `../ROADMAP.md` ("Target data model"). Don't port v4 content types one-to-one.

## Commands
```bash
npm install
npm run develop      # dev server + admin at http://localhost:1337/admin (auto-reload)
npm run build        # build admin panel
npm run start        # production mode
npm run strapi -- <cmd>   # e.g. `npm run strapi -- generate`
node scripts/seed.js # (Phase 1) load demo data — fake people only
```
Copy `.env.example` → `.env` and set real random secrets (`openssl rand -base64 32`).

## Environment
| Var | Notes |
|---|---|
| `HOST`, `PORT` | default 0.0.0.0 / 1337 |
| `PUBLIC_URL` | this server's public address; falls back to Render's `RENDER_EXTERNAL_URL`; empty on a laptop |
| `APP_KEYS`, `API_TOKEN_SALT`, `ADMIN_JWT_SECRET`, `TRANSFER_TOKEN_SALT`, `JWT_SECRET`, `ENCRYPTION_KEY` | unique random per environment (`APP_KEYS`: four keys, comma separated) |
| `PHONE_HASH_SECRET` | required, its own random value; changing it forgets phone confirmations and the blocklist |
| `DATABASE_CLIENT` | `sqlite` locally, `postgres` everywhere else |
| `DATABASE_URL`, `DATABASE_SSL` | managed Postgres (Neon/Supabase) |
| `DATABASE_POOL_MIN`, `DATABASE_POOL_MAX`, `DATABASE_CONNECTION_TIMEOUT` | optional tuning |
| `CLOUDINARY_NAME`, `CLOUDINARY_KEY`, `CLOUDINARY_SECRET` | uploads (Render disk is wiped on deploy) |
| `CORS_ORIGINS` | comma-separated frontend URLs (Next.js app, admin) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `EMAIL_FROM`, `EMAIL_REPLY_TO` | email (password reset, registration). Required when deployed: without `SMTP_HOST` Strapi uses sendmail, which only works on a laptop |
| `WEB_PUBLIC_URL` | web app's public address, used in SMS and password reset emails |
| `WEB_PROXY_SECRET` | shared with the web app so it can pass on the visitor's IP; must match on both sides |
| `IS_PROXIED`, `MAX_IPS_COUNT` | `true` and `1` behind one host proxy (Render) so client IPs are right |
| `LIMIT_*` (nine rate limits) | abuse limits with defaults in `config/abuse.js`; list in `.env.example` |
| `SMS_PROVIDER` | `console` (local only, blocked in production) or `africastalking` |
| `AT_USERNAME`, `AT_API_KEY`, `AT_SHORTCODE` | Africa's Talking (use `sandbox` as the username until tested) |
| `SHOW_DEMO_PROVIDERS` | local only: list unverified demo profiles; ignored in production |
| `FRONTEND_REVALIDATE_URL`, `REVALIDATE_SECRET` | planned, not in the code yet: Strapi webhook → Next.js `/api/revalidate` on publish/unpublish |
Keep `.env.example` in sync whenever you add a variable.

## Layout
```
config/            server, database, middlewares (CORS/CSP), plugins (upload, i18n)
src/api/<name>/    content-types/<name>/schema.json, controllers, routes, services, policies
src/components/    reusable components (profile sections, status history)
src/index.js       bootstrap: create roles/permissions + locales idempotently
scripts/           seed and maintenance scripts
```

## Conventions
- Use Strapi factories (`createCoreController/Router/Service`) and extend them; put
  business logic in **services**, keep controllers thin.
- Mark sensitive attributes `"private": true` (emails, phones, bar numbers, help-request
  description/contact). Check API responses after every schema change.
- Phone numbers are **strings in E.164** (`+2567XXXXXXXX`), never integers.
- Ratings are integers 1–5; never store ratings as images.
- Translatable fields use the i18n plugin (`pluginOptions.i18n.localized: true`); locales
  `en`, `fr`, `sw`, `ar`.
- Roles and permissions are set **in code** (bootstrap), not only by clicking in the admin,
  so every environment matches. Public = read-only + `help-request.create` + `review.create`.
- Custom endpoints (help-request create, status lookup, channel webhooks) must validate
  input, rate-limit, and never return private fields.
- The Next.js app reads public content with a **read-only API token** (`STRAPI_API_TOKEN`) from
  the server, and calls create endpoints from server actions. Keep response shapes stable;
  if you change a content type, update `src/lib/strapi.ts` types in the frontend.
- Webhooks (`/api/channels/*`) respond within a few seconds, verify the request source,
  and log events **without** phone numbers or message text.

## Never
- Commit `.env`, `.tmp/`, `*.db`, or exports of real data.
- Grant the Public role `update` or `delete` on anything.
- Log or return personal data in errors.
- Run destructive migrations or delete content without asking.

## Known issues on `main` (v4)
- Public role has create/update/delete on most collections → fix in admin (Phase 0).
- `.tmp/data.db` is tracked in Git → remove + `.gitignore` (Phase 0).
- Duplicate models: `aider`, `ubuntu-aidercarouselcard` duplicate `lawyer`.
- `lawyer.acqiured` is a typo; `phone`/`tel` are `biginteger`.
- `react-router-dom@5`/`styled-components` in deps are admin leftovers — not needed in v5.
