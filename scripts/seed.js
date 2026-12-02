'use strict';

/**
 * Practice areas and sample legal guides in en, fr, sw and ar. Guides are
 * placeholders saved as DRAFTS: they contain no legal advice and must not be
 * published before a qualified reviewer has written and approved the text.
 * Re-runnable: existing entries and translations are left alone.
 *
 *   npm run seed
 */

const { createStrapi, compileStrapi } = require('@strapi/strapi');
const { practiceAreas, guides, guideText } = require('./seed-data');

const LOCALES = ['en', 'fr', 'sw', 'ar'];

/** Creates the entry in English, then adds whichever translations are missing. */
async function ensure(strapi, uid, slug, dataFor, shared = {}) {
  const documents = strapi.documents(uid);
  let entry = await documents.findFirst({ locale: 'en', filters: { slug } });
  let added = 0;
  if (!entry) {
    entry = await documents.create({ locale: 'en', data: { ...dataFor('en'), slug, ...shared } });
    added += 1;
  }
  const { documentId } = entry;
  for (const locale of LOCALES.slice(1)) {
    if (await documents.findOne({ documentId, locale })) continue;
    await documents.update({ documentId, locale, data: { ...dataFor(locale), slug, ...shared } });
    added += 1;
  }
  return { documentId, added };
}

async function main() {
  const strapi = await createStrapi(await compileStrapi()).load();
  strapi.log.level = 'warn';
  try {
    const areas = {};
    let added = 0;
    for (const [slug, names] of Object.entries(practiceAreas)) {
      const result = await ensure(strapi, 'api::practice-area.practice-area', slug, (locale) => ({
        name: names[locale],
      }));
      areas[slug] = result.documentId;
      added += result.added;
    }
    console.log(`practice areas: ${added} locale entries added`);

    added = 0;
    for (const { slug, area, titles } of guides) {
      const result = await ensure(
        strapi,
        'api::legal-guide.legal-guide',
        slug,
        (locale) => guideText(locale, titles[locale]),
        { practiceArea: areas[area], country: 'UG' }
      );
      added += result.added;
    }
    console.log(`draft legal guides: ${added} locale entries added`);
  } finally {
    await strapi.destroy();
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(`Seed failed: ${error.message}`);
    process.exit(1);
  }
);
