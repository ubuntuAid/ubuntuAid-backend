'use strict';

/**
 * Copies the v4 placeholder data into Strapi 5. Reads the v4 SQLite file
 * directly, never writes to it, and prints counts only (no personal data).
 *
 *   npm run migrate:v4 -- --db <v4 data.db> [--with-photos --uploads <v4 public dir>]
 */

const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const Database = require('better-sqlite3');
const { createStrapi, compileStrapi } = require('@strapi/strapi');
const { practiceAreas, legacyAreas } = require('./seed-data');
const { untouchedByPeople } = require('./migration-marker');

const { values: args } = parseArgs({
  options: {
    db: { type: 'string' },
    uploads: { type: 'string' },
    'with-photos': { type: 'boolean', default: false },
  },
});

if (!args.db || !fs.existsSync(args.db)) {
  console.error('Pass --db <path to the v4 data.db>');
  process.exit(1);
}
if (args['with-photos'] && !args.uploads) {
  console.error('--with-photos needs --uploads <path to the v4 public folder>');
  process.exit(1);
}

const v4 = new Database(path.resolve(args.db), { readonly: true, fileMustExist: true });
const all = (sql, ...params) => v4.prepare(sql).all(...params);

const text = (value) => (value === null || value === undefined ? null : String(value).trim() || null);
const join = (...parts) => parts.map(text).filter(Boolean).join(' - ') || null;

// Shown instead of the v4 filler text. Demo phone numbers are never copied.
const DEMO_BIO = 'Demo profile. This is sample data, not a real provider.';
const demoBio = (value) => (!text(value) || /lorem ipsum/i.test(value) ? DEMO_BIO : text(value));

function toEmail(value) {
  if (!value) return null;
  let email = String(value).replace(/^mailto:/i, '').split('?')[0];
  try {
    email = decodeURIComponent(email);
  } catch {
    return null;
  }
  email = email.trim();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && !email.endsWith('@example.com') ? email : null;
}

const slugify = (value) =>
  value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

// v4 table -> v5 component field
const SECTIONS = {
  experience: ['experiences', 'experience', (r) => [r.role, r.company, r.timeframe]],
  education: ['educations', 'education', (r) => [r.course, r.institute, r.finalyear]],
  publications: ['publications', 'publication', (r) => [r.title, null, r.pubyear]],
  honours: ['honors', 'honor', (r) => [r.honor_title, r.honor_name, r.honor_year]],
  associations: ['associations', 'association', (r) => [r.name, r.status, r.time]],
  engagements: ['engagements', 'engagement', (r) => [join(r.engagement, r.topic), null, r.year]],
};

function section(lawyerId, [table, singular, map]) {
  const rows = all(
    `SELECT t.* FROM ${table} t
       JOIN ${table}_lawyer_links l ON l.${singular}_id = t.id
      WHERE l.lawyer_id = ? ORDER BY l.${singular}_order`,
    lawyerId
  );
  return rows
    .map((row) => {
      const [title, organisation, period] = map(row).map(text);
      return title && { title, organisation, period };
    })
    .filter(Boolean);
}

async function practiceArea(strapi, name) {
  const documents = strapi.documents('api::practice-area.practice-area');
  const slug = legacyAreas[slugify(name)] ?? slugify(name);
  const existing = await documents.findFirst({ filters: { slug } });
  return (existing ?? (await documents.create({ data: { name: practiceAreas[slug]?.en ?? name, slug } }))).documentId;
}

async function uploadPhoto(strapi, lawyerId) {
  const [file] = all(
    `SELECT f.* FROM files f JOIN files_related_morphs m ON m.file_id = f.id
      WHERE m.related_type = 'api::lawyer.lawyer' AND m.field = 'profile' AND m.related_id = ?`,
    lawyerId
  );
  if (!file) return null;
  const root = path.resolve(args.uploads);
  const filepath = path.join(root, file.url);
  if (!filepath.startsWith(root + path.sep) || !fs.existsSync(filepath)) return null;
  const [uploaded] = await strapi
    .plugin('upload')
    .service('upload')
    .upload({
      data: { fileInfo: { name: `demo-provider-${lawyerId}` } },
      files: {
        filepath,
        originalFilename: `demo-provider-${lawyerId}${file.ext}`,
        mimetype: file.mime,
        size: fs.statSync(filepath).size,
      },
    });
  return uploaded.id;
}

/** Fixes demo records made by earlier runs, unless a person has edited them. */
async function cleanDemoProvider(strapi, documents, { documentId }) {
  const record = await strapi.db
    .query('api::provider.provider')
    .findOne({ where: { documentId }, populate: ['updatedBy'] });
  if (!untouchedByPeople(record)) return false;
  const { isDemo, phone, bio } = record;
  if (!isDemo || (!phone && demoBio(bio) === bio)) return false;
  await documents.update({ documentId, data: { phone: null, bio: demoBio(bio) } });
  return true;
}

async function migrateProviders(strapi) {
  const documents = strapi.documents('api::provider.provider');
  const ids = new Map();
  let created = 0;
  let cleaned = 0;

  for (const lawyer of all('SELECT * FROM lawyers ORDER BY id')) {
    const legacyId = `lawyer:${lawyer.id}`;
    const existing = await documents.findFirst({ filters: { legacyId } });
    if (existing) {
      ids.set(lawyer.id, existing.documentId);
      if (await cleanDemoProvider(strapi, documents, existing)) cleaned += 1;
      continue;
    }

    const name = text(lawyer.name) ?? `Demo provider ${lawyer.id}`;
    const area = text(lawyer.practice);
    const district = text(lawyer.location)?.split(',')[0].trim();
    const photo = args['with-photos'] ? await uploadPhoto(strapi, lawyer.id) : null;

    const data = {
      name,
      slug: `${slugify(name) || 'provider'}-demo-${lawyer.id}`,
      type: 'lawyer',
      bio: demoBio(lawyer.caption),
      practiceAreas: area ? [await practiceArea(strapi, area)] : [],
      locations: district ? [{ district, country: 'UG' }] : [],
      phone: null,
      email: toEmail(lawyer.message),
      barNumber: text(lawyer.license),
      acceptsProBono: false,
      verificationStatus: 'pending',
      source: 'added-by-team',
      isDemo: true,
      legacyId,
      ...(photo && { photo }),
    };
    for (const [field, source] of Object.entries(SECTIONS)) {
      data[field] = section(lawyer.id, source);
    }

    const document = await documents.create({ data });
    ids.set(lawyer.id, document.documentId);
    created += 1;
  }
  console.log(`providers: ${created} created, ${ids.size - created} already there, ${cleaned} cleaned`);
  return ids;
}

async function migrateReviews(strapi, providers) {
  const documents = strapi.documents('api::review.review');
  let created = 0;
  let skipped = 0;

  const rows = all(
    `SELECT r.*, l.lawyer_id FROM reviews r
       LEFT JOIN reviews_lawyer_links l ON l.review_id = r.id ORDER BY r.id`
  );
  for (const review of rows) {
    const legacyId = `review:${review.id}`;
    const body = [text(review.title), text(review.reviewbody)].filter(Boolean).join('\n\n');
    const provider = providers.get(review.lawyer_id);
    const valid = provider && body && review.rating >= 1 && review.rating <= 5;
    if (!valid || (await documents.findFirst({ filters: { legacyId } }))) {
      skipped += 1;
      continue;
    }
    await documents.create({
      data: {
        provider,
        rating: review.rating,
        body,
        // `posting` was "post anonymously" in v4.
        displayName: review.posting ? null : text(review.first_name),
        email: toEmail(review.email),
        moderation: 'pending',
        legacyId,
      },
    });
    created += 1;
  }
  console.log(`reviews: ${created} created, ${skipped} skipped`);
}

async function main() {
  const strapi = await createStrapi(await compileStrapi()).load();
  strapi.log.level = 'warn';
  try {
    await migrateReviews(strapi, await migrateProviders(strapi));
  } finally {
    await strapi.destroy();
    v4.close();
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    // Validation errors can carry field values, so print the message only.
    console.error(`Migration failed: ${error.message}`);
    process.exit(1);
  }
);
