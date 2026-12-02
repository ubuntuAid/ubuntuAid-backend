'use strict';

const {
  ensureUserRoles,
  ensurePartnerAdminRole,
  revokeCoreHelpRequestAccess,
  grant,
} = require('./roles');

const LOCALES = [
  { code: 'en', name: 'English (en)' },
  { code: 'fr', name: 'French (fr)' },
  { code: 'sw', name: 'Swahili (sw)' },
  { code: 'ar', name: 'Arabic (ar)' },
];

// Public is read-only. Create endpoints for help requests and reviews are added
// with their validating controllers (Phase 2).
const PUBLIC_ACTIONS = ['practice-area', 'provider', 'legal-guide'].flatMap((name) =>
  ['find', 'findOne'].map((action) => `api::${name}.${name}.${action}`)
);

async function ensureLocales(strapi) {
  const locales = strapi.plugin('i18n').service('locales');
  for (const locale of LOCALES) {
    if (!(await locales.findByCode(locale.code))) await locales.create(locale);
  }
  await locales.setDefaultLocale({ code: 'en' });
}

async function ensurePublicPermissions(strapi) {
  const role = await strapi.db
    .query('plugin::users-permissions.role')
    .findOne({ where: { type: 'public' } });
  await grant(strapi, role, PUBLIC_ACTIONS);
}

module.exports = {
  register() {},

  async bootstrap({ strapi }) {
    await ensureLocales(strapi);
    await ensurePublicPermissions(strapi);
    await ensureUserRoles(strapi);
    await revokeCoreHelpRequestAccess(strapi);
    await ensurePartnerAdminRole(strapi);
  },
};
