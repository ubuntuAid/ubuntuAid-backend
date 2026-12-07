'use strict';

// The one public write: no account needed, but the phone must be confirmed.
module.exports = {
  routes: [
    { method: 'POST', path: '/help-requests', handler: 'public-help-request.create', config: { auth: false } },
  ],
};
