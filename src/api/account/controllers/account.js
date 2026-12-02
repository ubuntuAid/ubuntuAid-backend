'use strict';

/** What the signed-in person's dashboard should show. Nothing else about them. */
module.exports = {
  async find(ctx) {
    // People only: API tokens and admin sessions have no account here.
    if (ctx.state.auth?.strategy?.name !== 'users-permissions') return ctx.forbidden();
    const user = await strapi.db.query('plugin::users-permissions.user').findOne({
      where: { id: ctx.state.user.id },
      populate: ['role', 'organisation'],
    });
    let data = { role: 'other' };
    if (user.role?.type === 'provider') {
      const provider = await strapi.db
        .query('api::provider.provider')
        .findOne({ where: { user: { id: user.id } } });
      if (provider) {
        const { name, verificationStatus } = provider;
        data = { role: 'provider', provider: { name, verificationStatus } };
      }
    } else if (user.role?.type === 'partner' && user.organisation) {
      data = { role: 'partner', organisation: { name: user.organisation.name } };
    }
    ctx.set('Cache-Control', 'no-store');
    ctx.body = { data };
  },
};
