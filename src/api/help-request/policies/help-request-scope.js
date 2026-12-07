'use strict';

// A provider sees only work that has been given to them, never the triage queue.
const ASSIGNED_STATUSES = ['assigned', 'in_progress', 'referred', 'closed'];

async function providerFilters(strapi, user) {
  // Checked on every request, so suspending a provider cuts access at once.
  const profiles = await strapi.db.query('api::provider.provider').findMany({
    where: { user: { id: user.id }, verificationStatus: 'verified', isDemo: false },
  });
  if (!profiles.length) return null;
  return {
    assignedProvider: { documentId: { $in: [...new Set(profiles.map((p) => p.documentId))] } },
    status: { $in: ASSIGNED_STATUSES },
  };
}

function partnerFilters(strapi, user) {
  const documentId = user.organisation?.documentId;
  return documentId ? { organisation: { documentId } } : null;
}

/**
 * Works out which help requests the signed-in user may see and stores the filter
 * on the request. Anyone without a role and the matching link gets nothing.
 */
module.exports = async (policyContext, config, { strapi }) => {
  const { user: session, auth } = policyContext.state;
  // API tokens and admin sessions are not people with a provider or organisation.
  if (auth?.strategy?.name !== 'users-permissions' || !session) return false;

  const user = await strapi.db.query('plugin::users-permissions.user').findOne({
    where: { id: session.id },
    populate: ['role', 'organisation'],
  });
  const build = { provider: providerFilters, partner: partnerFilters }[user?.role?.type];
  const filters = build && (await build(strapi, user));
  if (!filters) return false;

  policyContext.state.helpRequestScope = { role: user.role.type, filters };
  return true;
};
