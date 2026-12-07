'use strict';

const { createCoreController } = require('@strapi/strapi').factories;

// No core routes for this type.
module.exports = createCoreController('api::blocked-contact.blocked-contact');
