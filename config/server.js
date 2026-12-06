const cronTasks = require('./cron-tasks');

module.exports = ({ env }) => ({
  host: env('HOST', '0.0.0.0'),
  port: env.int('PORT', 1337),
  // Public address of this server (used in admin links and password reset). Render also
  // provides RENDER_EXTERNAL_URL. Empty on a laptop.
  url: env('PUBLIC_URL', env('RENDER_EXTERNAL_URL', '')),
  app: {
    keys: env.array('APP_KEYS'),
  },
  // Behind a host's reverse proxy, set IS_PROXIED=true so client addresses are right.
  proxy: { koa: env.bool('IS_PROXIED', false), maxIpsCount: env.int('MAX_IPS_COUNT', 1) },
  cron: { enabled: true, tasks: cronTasks },
  webhooks: {
    populateRelations: env.bool('WEBHOOKS_POPULATE_RELATIONS', false),
  },
});
