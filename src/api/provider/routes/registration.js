'use strict';

// Public: creates a pending provider and its login. Nothing is listed or readable
// until the UbuntuAid team verifies it.
module.exports = {
  routes: [
    { method: 'POST', path: '/provider-registrations', handler: 'registration.create', config: { auth: false } },
  ],
};
