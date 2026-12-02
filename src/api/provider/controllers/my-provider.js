'use strict';

module.exports = {
  async find(ctx) {
    // People only: API tokens and admin sessions have no profile.
    if (ctx.state.auth?.strategy?.name !== 'users-permissions') return ctx.forbidden();
    const provider = await strapi.db.query('api::provider.provider').findOne({
      where: { user: { id: ctx.state.user.id } },
    });
    if (!provider) return ctx.notFound();
    ctx.set('Cache-Control', 'no-store');
    ctx.body = {
      data: { name: provider.name, verificationStatus: provider.verificationStatus },
    };
  },
};
