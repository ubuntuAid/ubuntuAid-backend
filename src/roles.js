'use strict';

// Roles are defined here so every environment gets the same ones.
//
// Help requests are only reachable through the my-help-request controller, which
// filters by the signed-in user's provider profile or organisation. Never grant a
// core help-request action to any API role: permissions cover every record.

const { TEAM_ROLE } = require('./utils/admin-user');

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
  'api::account.account.find',
  'api::help-request.my-help-request.find',
  'api::help-request.my-help-request.findOne',
  'api::help-request.my-help-request.update',
];

const PROVIDER = 'api::provider.provider';
const HELP_REQUEST = 'api::help-request.help-request';
const REVIEW = 'api::review.review';
const GUIDE = 'api::legal-guide.legal-guide';
const AREA = 'api::practice-area.practice-area';
const ORGANISATION = 'api::organisation.organisation';
const BLOCKED = 'api::blocked-contact.blocked-contact';
const USER = 'plugin::users-permissions.user';

const MEDIA = ['plugin::upload.read', 'plugin::upload.assets.create'];

/**
 * Admin panel roles. `content` lists actions per type. `only` and `except` narrow
 * the fields of one action ("type:action"); components match by their first name.
 */
const ADMIN_ROLES = [
  {
    name: 'UbuntuAid team',
    code: TEAM_ROLE,
    description: 'Verifies providers, triages requests. Permissions are reset at startup.',
    content: {
      [PROVIDER]: ['read', 'create', 'update'],
      // No create or delete: requests come from people, and are closed, not removed.
      [HELP_REQUEST]: ['read', 'update'],
      [REVIEW]: ['read', 'update'],
      [GUIDE]: ['read', 'create', 'update', 'delete', 'publish'],
      [AREA]: ['read'],
      [ORGANISATION]: ['read'],
      [BLOCKED]: ['read', 'create', 'update', 'delete'],
      // To link a provider to their login.
      [USER]: ['read'],
    },
    except: {
      // Stamped by the lifecycle hooks.
      [`${PROVIDER}:create`]: ['verifiedBy', 'verifiedAt', 'legacyId'],
      [`${PROVIDER}:update`]: ['verifiedBy', 'verifiedAt', 'legacyId'],
    },
    only: {
      [`${HELP_REQUEST}:update`]: [
        'status',
        'triageNotes',
        'assignedProvider',
        'organisation',
        'practiceArea',
      ],
      [`${REVIEW}:update`]: ['moderation'],
    },
  },
  {
    name: 'Partner admin',
    code: 'ubuntuaid-partner-admin',
    description: 'Manages legal guides. Never verifies providers. Reset at startup.',
    content: {
      [GUIDE]: ['read', 'create', 'update', 'delete', 'publish'],
      [PROVIDER]: ['read'],
      [AREA]: ['read'],
      [ORGANISATION]: ['read'],
    },
    except: {
      [`${PROVIDER}:read`]: ['phone', 'email', 'barNumber', 'verificationNotes', 'user', 'verifiedBy', 'consentToChecksAt'],
    },
  },
];

// Strapi's built-in Editor and Author roles must never reach these.
const SENSITIVE = [PROVIDER, HELP_REQUEST, REVIEW, BLOCKED, USER];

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

async function ensureAdminRoles(strapi) {
  const roles = strapi.service('admin::role');
  const contentActions = strapi
    .service('admin::permission')
    .actionProvider.values()
    .filter((action) => action.section === 'contentTypes');
  const available = strapi.service('admin::content-type').getPermissionsWithNestedFields(contentActions);
  const locales = (await strapi.plugin('i18n').service('locales').find()).map((l) => l.code);

  for (const { content, only = {}, except = {}, ...definition } of ADMIN_ROLES) {
    const role =
      (await roles.findOne({ code: definition.code })) ?? (await roles.create(definition));

    const permissions = Object.entries(content).flatMap(([subject, actions]) =>
      actions.map((name) => {
        const action = `plugin::content-manager.explorer.${name}`;
        const found = available.find((p) => p.action === action && p.subject === subject);
        const properties = { ...found?.properties };
        const key = `${subject}:${name}`;
        if (properties.fields) {
          const matches = (list, field) => list.includes(field.split('.')[0]);
          if (only[key]) properties.fields = properties.fields.filter((f) => matches(only[key], f));
          if (except[key]) properties.fields = properties.fields.filter((f) => !matches(except[key], f));
        }
        if (strapi.contentTypes[subject].pluginOptions?.i18n?.localized) properties.locales = locales;
        return { action, subject, properties, conditions: [] };
      })
    );
    permissions.push(...MEDIA.map((action) => ({ action, subject: null })));
    await roles.assignPermissions(role.id, permissions);
  }
}

async function restrictDefaultAdminRoles(strapi) {
  const permissions = strapi.db.query('admin::permission');
  const granted = await permissions.findMany({
    where: {
      subject: { $in: SENSITIVE },
      role: { code: { $in: ['strapi-editor', 'strapi-author'] } },
    },
  });
  for (const { id } of granted) await permissions.delete({ where: { id } });
}

module.exports = {
  ensureUserRoles,
  ensureAdminRoles,
  restrictDefaultAdminRoles,
  revokeCoreHelpRequestAccess,
  grant,
};
