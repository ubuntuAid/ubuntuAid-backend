'use strict';

const { timingSafeEqual } = require('node:crypto');
const { isIP } = require('node:net');

/**
 * The web app calls Strapi from its own server. With the shared secret, take the
 * visitor's address from its header, so every rate limit (including Strapi's own
 * sign-in limit) counts per visitor and not for the whole web app.
 */
module.exports = () => async (ctx, next) => {
  const secret = process.env.WEB_PROXY_SECRET;
  const forwarded = ctx.get('x-ubuntuaid-client-ip');
  if (secret && isIP(forwarded)) {
    const given = Buffer.from(ctx.get('x-ubuntuaid-proxy-secret'));
    const expected = Buffer.from(secret);
    if (given.length === expected.length && timingSafeEqual(given, expected)) {
      ctx.request.ip = forwarded;
    }
  }
  await next();
};
