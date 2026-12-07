'use strict';

// Open to people without an account; protected by rate limits and the blocklist.
const config = { auth: false };

module.exports = {
  routes: [
    { method: 'POST', path: '/phone-verifications', handler: 'phone-verification.send', config },
    { method: 'POST', path: '/phone-verifications/confirm', handler: 'phone-verification.confirm', config },
  ],
};
