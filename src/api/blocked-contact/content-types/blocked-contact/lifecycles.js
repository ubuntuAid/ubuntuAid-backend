'use strict';

const { actingAdmin, refuse } = require('../../../../utils/admin-user');
const { normalisePhone, hashPhone, maskPhone } = require('../../../../utils/phone');
const { parseRange } = require('../../../../utils/blocklist');

/** Replaces a typed phone number by its hash, keeping only the last digits. */
function prepare(data, existing) {
  delete data.phoneHash;
  // A value starting with "…" is the mask: the number was not changed.
  if (data.phone && !data.phone.startsWith('…')) {
    const phone = normalisePhone(data.phone);
    if (!phone) refuse('Write the phone number in international form, e.g. +256…');
    data.phoneHash = hashPhone(phone);
    data.phone = maskPhone(phone);
  }
  if (data.ipRange && !parseRange(data.ipRange)) refuse('The IP range is not valid');
  const phoneHash = data.phoneHash ?? existing?.phoneHash;
  const ipRange = data.ipRange === undefined ? existing?.ipRange : data.ipRange;
  if (!phoneHash && !ipRange) refuse('Give a phone number or an IP range');
  const admin = actingAdmin();
  if (admin) data.blockedBy = admin.id;
}

module.exports = {
  beforeCreate({ params: { data } }) {
    prepare(data, null);
  },
  async beforeUpdate({ params: { data, where } }) {
    const existing = await strapi.db.query('api::blocked-contact.blocked-contact').findOne({ where });
    prepare(data, existing);
  },
};
