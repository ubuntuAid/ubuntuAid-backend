'use strict';

// The only REST routes for help requests. There is deliberately no core router.
const config = { policies: ['api::help-request.help-request-scope'] };

module.exports = {
  routes: [
    { method: 'GET', path: '/my/help-requests', handler: 'my-help-request.find', config },
    { method: 'GET', path: '/my/help-requests/:documentId', handler: 'my-help-request.findOne', config },
  ],
};
