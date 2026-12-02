'use strict';

const { createCoreRouter } = require('@strapi/strapi').factories;

const listedOnly = { middlewares: ['global::listed-providers'] };

// Read only: providers are added and verified in the admin panel.
module.exports = createCoreRouter('api::provider.provider', {
  only: ['find', 'findOne'],
  config: { find: listedOnly, findOne: listedOnly },
});
