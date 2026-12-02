'use strict';

const {
  ensureUserRoles,
  ensureAdminRoles,
  restrictDefaultAdminRoles,
  revokeCoreHelpRequestAccess,
  grant,
} = require('./roles');
const { ensureAdminViews } = require('./admin-views');
const { webUrl } = require('./utils/web-url');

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

/** Password reset emails link to the web app's page, not to Strapi. */
async function ensurePasswordResetLink(strapi) {
  const store = strapi.store({ type: 'plugin', name: 'users-permissions' });
  const advanced = (await store.get({ key: 'advanced' })) ?? {};
  const url = `${webUrl()}/reset-password`;
  if (advanced.email_reset_password !== url) {
    await store.set({ key: 'advanced', value: { ...advanced, email_reset_password: url } });
  }
}

module.exports = {
  register() {},

  async bootstrap({ strapi }) {
    await ensureLocales(strapi);
    await ensurePublicPermissions(strapi);
    await ensureUserRoles(strapi);
    await revokeCoreHelpRequestAccess(strapi);
    await ensureAdminRoles(strapi);
    await restrictDefaultAdminRoles(strapi);
    await ensureAdminViews(strapi);
    await ensurePasswordResetLink(strapi);
    // Providers from before verification existed start as pending.
    await strapi.db
      .query('api::provider.provider')
      .updateMany({ where: { verificationStatus: null }, data: { verificationStatus: 'pending' } });
  },
};
