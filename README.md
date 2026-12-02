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

## Who can read help requests

Signed-in users read them only at `GET /api/my/help-requests` (and `/:documentId`):

- role `Provider`: requests assigned to the user's `providerProfile`;
- role `Partner admin` (Users & Permissions): requests of the user's `organisation`,
  without contact details.

A super admin sets the role and the link on each user in the admin panel. There are
no core REST routes for help requests. Never add them or grant them to a role.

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
