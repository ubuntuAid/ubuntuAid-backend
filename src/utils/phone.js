'use strict';

const { createHmac } = require('node:crypto');

/** International (E.164) form, allowing spaces and dashes. Null if it is not one. */
function normalisePhone(value) {
  const phone = String(value ?? '').replace(/[\s()-]/g, '');
  return /^\+[1-9]\d{6,14}$/.test(phone) ? phone : null;
}

/** Keyed hash: phone numbers and 6-digit codes are too guessable for a plain one. */
function hash(value) {
  const secret = process.env.PHONE_HASH_SECRET;
  if (!secret || secret === 'tobemodified') throw new Error('PHONE_HASH_SECRET is not set');
  return createHmac('sha256', secret).update(value).digest('hex');
}

const hashPhone = (phone) => hash(`phone:${phone}`);
const maskPhone = (phone) => `…${phone.slice(-4)}`;

module.exports = { normalisePhone, hash, hashPhone, maskPhone };
