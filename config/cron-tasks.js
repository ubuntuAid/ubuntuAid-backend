'use strict';

module.exports = {
  deleteExpiredPhoneVerifications: {
    task: ({ strapi }) =>
      strapi.db
        .query('api::phone-verification.phone-verification')
        .deleteMany({ where: { expiresAt: { $lt: new Date() } } }),
    options: { rule: '*/15 * * * *' },
  },
};
