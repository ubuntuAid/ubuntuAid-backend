'use strict';

/** Public address of the web app, used in SMS and emails. */
const webUrl = () => (process.env.WEB_PUBLIC_URL || 'http://localhost:3000').replace(/\/+$/, '');

module.exports = { webUrl };
