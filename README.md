# UbuntuAid backend (Strapi 5)

## Run locally (Node 24)

```bash
npm install
cp .env.example .env     # replace every "tobemodified" with its own random value
npm run develop          # admin at http://localhost:1337/admin
```

SQLite is used unless `DATABASE_CLIENT=postgres` and `DATABASE_URL` are set.
Locales (en, fr, sw, ar) and read-only Public permissions are created at startup.

## Roles and seed data

Startup also creates the `Provider` (API users) and `Partner admin` (admin panel)
roles from `src/roles.js`. Partner admin permissions are reset on every start, so
change them in code. Stop the server, then:

```bash
npm run seed   # practice areas + 3 placeholder guides (en, fr, sw, ar), as drafts
```

The guides contain no legal advice. Do not publish them without legal review.

## Provider verification

Providers start as `pending`. Only the `UbuntuAid team` admin role (or a super
admin) can change `verificationStatus`; choosing `verified` records who and when.
The public API lists verified providers only. Demo profiles cannot be verified; set
`SHOW_DEMO_PROVIDERS=true` to see them locally. Give team members the role in
Settings -> Administration panel -> Users. Write due-diligence notes only: never
upload identity documents.

The admin menu has **New requests** and **Pending providers** links.

## Asking for help (no account)

1. `POST /api/phone-verifications` `{ "data": { "phone", "language" } }`
2. `POST /api/phone-verifications/confirm` `{ "data": { "phone", "code" } }` returns a token
3. `POST /api/help-requests` `{ "data": { "phone", "verificationToken", "language",
   "practiceArea", "description", "location", "consentGiven": true } }`

Locally the code is printed in the Strapi terminal. Limits are in `config/abuse.js`.
They are held in memory, so run a single instance. Block a number or address range
with a Blocked Contact entry.

## Other endpoints used by the web app

- `POST /api/provider-registrations`: a pending provider and its login (public).
- `POST /api/help-request-status` `{ referenceCode, phoneLast4 }`: status only (public).
- `GET /api/my/account`: the signed-in person's role, and their application status or
  organisation name.

`WEB_PUBLIC_URL` is the web app address used in the reference-code SMS and in password
reset links. Reset emails need a real email provider; the default `sendmail` rarely
delivers.

The web app sends the visitor's address with `WEB_PROXY_SECRET`; set the same value
in both apps. Sign-in tokens last one hour.

## Who can read help requests

Signed-in users read them only at `GET /api/my/help-requests` (and `/:documentId`):

- role `Provider`: requests assigned to the verified provider whose `user` they are;
- role `Partner admin` (Users & Permissions): requests of the user's `organisation`,
  without contact details.

The team links a login to a provider with the provider's `user` field. A super admin
creates logins and sets their role and organisation. There are no core REST routes
for help requests. Never add them or grant them to a role.

## Tests

```bash
npm test   # boots Strapi against a throwaway database, .tmp/test.db
```

## Bring over the v4 placeholder data

Stop the server first, then:

```bash
npm run migrate:v4 -- --db <path to the backed-up v4 data.db>
```

Every migrated person is marked `isDemo`, and reviews start as `pending`.
Running it again adds nothing. Photos are skipped unless you pass
`--with-photos --uploads <path to the v4 public/ folder>`; only do that for
pictures you have consent to use.
