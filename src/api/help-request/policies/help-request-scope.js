'use strict';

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
    populate: ['role', 'organisation', 'providerProfile'],
  });

  const scopes = {
    provider: ['assignedProvider', user?.providerProfile?.documentId],
    partner: ['organisation', user?.organisation?.documentId],
  };
  const [field, documentId] = scopes[user?.role?.type] ?? [];
  if (!documentId) return false;

  policyContext.state.helpRequestScope = {
    role: user.role.type,
    filters: { [field]: { documentId } },
  };
  return true;
};
