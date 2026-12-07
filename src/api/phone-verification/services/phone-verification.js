'use strict';

const { createCoreService } = require('@strapi/strapi').factories;

// No core routes for this type.
module.exports = createCoreService('api::phone-verification.phone-verification');
