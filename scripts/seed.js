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
const { practiceAreas, legacyAreas, guides, guideText } = require('./seed-data');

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

/**
 * Moves demo providers off the practice areas the v4 migration created, then
 * deletes those. An area still used by anything else is kept and reported.
 */
async function mergeLegacyAreas(strapi, areas) {
  const areaDocuments = strapi.documents('api::practice-area.practice-area');
  const providers = strapi.documents('api::provider.provider');

  for (const [oldSlug, slug] of Object.entries(legacyAreas)) {
    const old = await areaDocuments.findFirst({ locale: 'en', filters: { slug: oldSlug } });
    if (!old) continue;
    const { documentId } = old;

    const demo = await providers.findMany({
      filters: { practiceAreas: { documentId }, isDemo: true },
    });
    for (const provider of demo) {
      await providers.update({
        documentId: provider.documentId,
        data: { practiceAreas: { disconnect: [documentId], connect: [areas[slug]] } },
      });
      await providers.publish({ documentId: provider.documentId });
    }

    const uses = await Promise.all(
      [
        ['api::provider.provider', 'practiceAreas'],
        ['api::legal-guide.legal-guide', 'practiceArea'],
        ['api::help-request.help-request', 'practiceArea'],
      ].map(([uid, field]) => strapi.documents(uid).count({ filters: { [field]: { documentId } } }))
    );
    const remaining = uses.reduce((sum, n) => sum + n, 0);
    if (remaining) {
      console.log(`practice area "${oldSlug}" kept: still used ${remaining} time(s)`);
      continue;
    }
    await areaDocuments.delete({ documentId, locale: '*' });
    console.log(`practice area "${oldSlug}" merged into "${slug}"`);
  }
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
    await mergeLegacyAreas(strapi, areas);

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
