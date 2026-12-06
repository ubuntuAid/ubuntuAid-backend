'use strict';

// The only REST routes for help requests. There is deliberately no core router.
const config = { policies: ['api::help-request.help-request-scope'] };

module.exports = {
  routes: [
    { method: 'GET', path: '/my/help-requests', handler: 'my-help-request.find', config },
    { method: 'GET', path: '/my/help-requests/:documentId', handler: 'my-help-request.findOne', config },
    // POST, not PATCH: the web app's server-side client only sends GET and POST.
    { method: 'POST', path: '/my/help-requests/:documentId/update', handler: 'my-help-request.update', config },
  ],
};
