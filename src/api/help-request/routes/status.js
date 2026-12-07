'use strict';

// A POST so that neither value ends up in a URL or an access log.
module.exports = {
  routes: [
    { method: 'POST', path: '/help-request-status', handler: 'status.check', config: { auth: false } },
  ],
};
