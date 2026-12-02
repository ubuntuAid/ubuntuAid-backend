'use strict';

// Roles are defined here so every environment gets the same ones.
//
// Help requests are only reachable through the my-help-request controller, which
// filters by the signed-in user's provider profile or organisation. Never grant a
// core help-request action to any role: Strapi permissions cover every record.
// Neither role can read reviews.

/** Users & Permissions role: provider accounts that sign in to the web app. */
const PROVIDER_ROLE = {
  type: 'provider',
  name: 'Provider',
  description: 'Pro bono lawyers, paralegals and legal aid organisations.',
};

/** Users & Permissions role: partner organisation staff reading their requests. */
const PARTNER_USER_ROLE = {
  type: 'partner',
  name: 'Partner admin',
  description: 'Staff of a partner organisation. Sees its help requests.',
};

const SIGNED_IN_ACTIONS = [
  ...['practice-area', 'provider', 'legal-guide'].flatMap((name) =>
    ['find', 'findOne'].map((action) => `api::${name}.${name}.${action}`)
  ),
  ...['user.me', 'auth.logout', 'auth.refresh', 'auth.changePassword'].map(
    (action) => `plugin::users-permissions.${action}`
  ),
  'api::help-request.my-help-request.find',
  'api::help-request.my-help-request.findOne',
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

async function ensureUserRoles(strapi) {
  const roles = strapi.db.query('plugin::users-permissions.role');
  for (const definition of [PROVIDER_ROLE, PARTNER_USER_ROLE]) {
    const role =
      (await roles.findOne({ where: { type: definition.type } })) ??
      (await roles.create({ data: definition }));
    await grant(strapi, role, SIGNED_IN_ACTIONS);
  }
}

/** Removes core help-request permissions, e.g. ones ticked by hand in the admin. */
async function revokeCoreHelpRequestAccess(strapi) {
  const permissions = strapi.db.query('plugin::users-permissions.permission');
  const granted = await permissions.findMany({
    where: { action: { $startsWith: 'api::help-request.help-request.' } },
  });
  for (const { id } of granted) await permissions.delete({ where: { id } });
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

module.exports = { ensureUserRoles, ensurePartnerAdminRole, revokeCoreHelpRequestAccess, grant };
