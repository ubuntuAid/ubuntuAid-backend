'use strict';

const { createCoreRouter } = require('@strapi/strapi').factories;

const publishedOnly = { middlewares: ['global::published-only'] };

module.exports = createCoreRouter('api::provider.provider', {
  config: { find: publishedOnly, findOne: publishedOnly },
});
