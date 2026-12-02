'use strict';

const { actingAdmin, relationAfter, refuse } = require('../../../../utils/admin-user');

const NEEDS_PROVIDER = ['assigned', 'in_progress'];

/** Triage rules (D12): only a verified, real provider can be given a request. */
async function check(data, existing) {
  const admin = actingAdmin();
  if (admin) {
    delete data.triagedBy;
    delete data.assignedBy;
  }

  const before = existing?.status ?? 'new';
  const previous = existing?.assignedProvider?.id ?? null;
  const next = relationAfter(data.assignedProvider, previous);
  const newlyAssigned = next !== null && next !== previous;

  if (newlyAssigned) {
    const provider = await strapi.db
      .query('api::provider.provider')
      .findOne({ where: { id: next } });
    if (provider?.verificationStatus !== 'verified' || provider.isDemo) {
      refuse('Requests can only be assigned to a verified provider');
    }
    if (['new', 'triaged'].includes(data.status ?? before)) data.status = 'assigned';
    if (admin) data.assignedBy = admin.id;
  }

  const status = data.status ?? before;
  if (NEEDS_PROVIDER.includes(status) && !next) refuse(`Status "${status}" needs an assigned provider`);
  if (admin && status !== before && !existing?.triagedBy) data.triagedBy = admin.id;
  if (status === 'closed' && before !== 'closed') data.closedAt = new Date();
}

module.exports = {
  async beforeCreate({ params: { data } }) {
    await check(data, null);
  },
  async beforeUpdate({ params: { data, where } }) {
    const existing = await strapi.db
      .query('api::help-request.help-request')
      .findOne({ where, populate: ['assignedProvider', 'triagedBy'] });
    await check(data, existing);
  },
  beforeUpdateMany({ params: { data } }) {
    if (data.status || data.assignedProvider) refuse('Triage requests one at a time');
  },
};
