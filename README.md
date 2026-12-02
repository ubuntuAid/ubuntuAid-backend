# UbuntuAid backend (Strapi 5)

## Run locally (Node 24)

```bash
npm install
cp .env.example .env     # replace every "tobemodified" with its own random value
npm run develop          # admin at http://localhost:1337/admin
```

SQLite is used unless `DATABASE_CLIENT=postgres` and `DATABASE_URL` are set.
Locales (en, fr, sw, ar) and read-only Public permissions are created at startup.

## Bring over the v4 placeholder data

Stop the server first, then:

```bash
npm run migrate:v4 -- --db <path to the backed-up v4 data.db>
```

Every migrated person is marked `isDemo`, and reviews start as `pending`.
Running it again adds nothing. Photos are skipped unless you pass
`--with-photos --uploads <path to the v4 public/ folder>`; only do that for
pictures you have consent to use.
