'use strict';

// SPIKE: replaced by the real plugin.
module.exports = () => ({
  controllers: {
    ping: {
      index(ctx) {
        ctx.body = { strategy: ctx.state.auth?.strategy?.name, user: ctx.state.user?.id };
      },
    },
  },
  routes: {
    admin: {
      type: 'admin',
      routes: [
        { method: 'GET', path: '/ping', handler: 'ping.index', config: { policies: ['admin::isAuthenticatedAdmin'] } },
      ],
    },
  },
});
