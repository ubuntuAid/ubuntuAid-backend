'use strict';

const HOUR = 60 * 60 * 1000;

// Per-address limits are generous: many phones share one mobile network address.
module.exports = ({ env }) => ({
  codesPerPhone: { max: env.int('LIMIT_CODES_PER_PHONE_HOUR', 3), windowMs: HOUR },
  codesPerIp: { max: env.int('LIMIT_CODES_PER_IP_HOUR', 20), windowMs: HOUR },
  confirmsPerIp: { max: env.int('LIMIT_CONFIRMS_PER_IP_HOUR', 60), windowMs: HOUR },
  requestsPerPhone: { max: env.int('LIMIT_REQUESTS_PER_PHONE_DAY', 3), windowMs: 24 * HOUR },
  registrationsPerIp: { max: env.int('LIMIT_REGISTRATIONS_PER_IP_DAY', 10), windowMs: 24 * HOUR },
  statusPerIp: { max: env.int('LIMIT_STATUS_PER_IP_HOUR', 30), windowMs: HOUR },
  // Four digits are guessable without this.
  statusPerCode: { max: env.int('LIMIT_STATUS_PER_CODE_HOUR', 5), windowMs: HOUR },
  updatesPerProvider: { max: env.int('LIMIT_UPDATES_PER_PROVIDER_HOUR', 60), windowMs: HOUR },
  requestsPerIp: { max: env.int('LIMIT_REQUESTS_PER_IP_DAY', 30), windowMs: 24 * HOUR },
});
