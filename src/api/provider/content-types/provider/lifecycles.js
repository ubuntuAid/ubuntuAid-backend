'use strict';

const { actingAdmin, isTeam, relationAfter, refuse } = require('../../../../utils/admin-user');

/**
 * The trust gate (D11): only the UbuntuAid team changes verification, and a
 * verified provider always records who verified them and when.
 */
function check(data, existing) {
  const before = existing?.verificationStatus ?? 'pending';
  const status = data.verificationStatus ?? before;
  const admin = actingAdmin();

  if (admin) {
    // Never take these from the form.
    delete data.verifiedBy;
    delete data.verifiedAt;
    if (status !== before) {
      if (!isTeam(admin)) refuse('Only the UbuntuAid team can change verification status');
      if (status === 'verified') {
        data.verifiedBy = admin.id;
        data.verifiedAt = new Date();
      }
    }
  }

  if (status !== 'verified') return;
  const by = relationAfter(data.verifiedBy, existing?.verifiedBy);
  const at = data.verifiedAt === undefined ? existing?.verifiedAt : data.verifiedAt;
  if (!by || !at) refuse('A verified provider needs verifiedBy and verifiedAt');
  if (data.isDemo ?? existing?.isDemo) refuse('A demo provider cannot be verified');
}

module.exports = {
  async beforeCreate({ params: { data } }) {
    data.registeredAt ??= new Date();
    // A new language of an existing provider inherits its verification, whatever
    // was sent: translating can neither grant nor remove it.
    const sibling =
      data.documentId &&
      (await strapi.db
        .query('api::provider.provider')
        .findOne({ where: { documentId: data.documentId }, populate: ['verifiedBy'] }));
    if (sibling) {
      data.verificationStatus = sibling.verificationStatus;
      data.verifiedBy = sibling.verifiedBy?.id ?? null;
      data.verifiedAt = sibling.verifiedAt;
      return;
    }
    check(data, null);
  },

  async beforeUpdate({ params: { data, where } }) {
    const existing = await strapi.db
      .query('api::provider.provider')
      .findOne({ where, populate: ['verifiedBy'] });
    check(data, existing);
  },

  // Bulk writes cannot be checked row by row, so they may not verify anyone.
  beforeCreateMany({ params: { data } }) {
    if ([data].flat().some((row) => row.verificationStatus === 'verified')) {
      refuse('Providers cannot be verified in bulk');
    }
  },
  beforeUpdateMany({ params: { data } }) {
    if (data.verificationStatus === 'verified') refuse('Providers cannot be verified in bulk');
  },
};
