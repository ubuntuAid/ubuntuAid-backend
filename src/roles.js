'use strict';

// Roles are defined here so every environment gets the same ones.
//
// Neither role can read help requests or reviews. Strapi permissions are per
// content type, so granting them would expose every record: "only mine / my
// organisation's" needs scoped controllers and a user <-> provider/organisation
// link first (Phase 2).

/** Users & Permissions role: provider accounts that sign in to the web app. */
const PROVIDER_ROLE = {
  type: 'provider',
  name: 'Provider',
  description: 'Pro bono lawyers, paralegals and legal aid organisations.',
};

const PROVIDER_ACTIONS = [
  ...['practice-area', 'provider', 'legal-guide'].flatMap((name) =>
    ['find', 'findOne'].map((action) => `api::${name}.${name}.${action}`)
  ),
  ...['user.me', 'auth.logout', 'auth.refresh', 'auth.changePassword'].map(
    (action) => `plugin::users-permissions.${action}`
  ),
];

/** Admin panel role: NGO staff. */
const PARTNER_ADMIN_ROLE = {
  name: 'Partner admin',
  code: 'ubuntuaid-partner-admin',
  description: 'Verifies providers and manages legal guides. Permissions are reset at startup.',
};

const explorer = (action) => `plugin::content-manager.explorer.${action}`;

const PARTNER_ADMIN_CONTENT = {
  'api::legal-guide.legal-guide': ['read', 'create', 'update', 'delete', 'publish'],
  // Publish is needed for a verification to reach the public version.
  'api::provider.provider': ['read', 'update', 'publish'],
  'api::practice-area.practice-area': ['read'],
  'api::organisation.organisation': ['read'],
};

// The only provider fields a partner can change.
const PROVIDER_VERIFICATION_FIELDS = ['verified', 'verifiedBy', 'verifiedAt'];

const PARTNER_ADMIN_MEDIA = ['plugin::upload.read', 'plugin::upload.assets.create'];

async function ensureProviderRole(strapi) {
  const roles = strapi.db.query('plugin::users-permissions.role');
  const role =
    (await roles.findOne({ where: { type: PROVIDER_ROLE.type } })) ??
    (await roles.create({ data: PROVIDER_ROLE }));
  await grant(strapi, role, PROVIDER_ACTIONS);
}

/** Adds any missing Users & Permissions actions to a role. */
async function grant(strapi, role, actions) {
  const permissions = strapi.db.query('plugin::users-permissions.permission');
  for (const action of actions) {
    const where = { action, role: role.id };
    if (!(await permissions.findOne({ where }))) await permissions.create({ data: where });
  }
}

async function ensurePartnerAdminRole(strapi) {
  const roles = strapi.service('admin::role');
  const role =
    (await roles.findOne({ code: PARTNER_ADMIN_ROLE.code })) ??
    (await roles.create(PARTNER_ADMIN_ROLE));

  const contentActions = strapi
    .service('admin::permission')
    .actionProvider.values()
    .filter((action) => action.section === 'contentTypes');
  const available = strapi.service('admin::content-type').getPermissionsWithNestedFields(contentActions);
  const locales = (await strapi.plugin('i18n').service('locales').find()).map((l) => l.code);

  const permissions = Object.entries(PARTNER_ADMIN_CONTENT).flatMap(([subject, actions]) =>
    actions.map((name) => {
      const action = explorer(name);
      const found = available.find((p) => p.action === action && p.subject === subject);
      const properties = { ...found?.properties };
      if (subject === 'api::provider.provider' && name === 'update') {
        properties.fields = PROVIDER_VERIFICATION_FIELDS;
      }
      if (strapi.contentTypes[subject].pluginOptions?.i18n?.localized) properties.locales = locales;
      return { action, subject, properties, conditions: [] };
    })
  );
  permissions.push(...PARTNER_ADMIN_MEDIA.map((action) => ({ action, subject: null })));

  await roles.assignPermissions(role.id, permissions);
}

module.exports = { ensureProviderRole, ensurePartnerAdminRole, grant };
