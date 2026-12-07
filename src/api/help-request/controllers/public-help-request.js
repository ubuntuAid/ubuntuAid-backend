'use strict';

const { randomInt } = require('node:crypto');
const { z } = require('zod');
const { normalisePhone, hash, hashPhone } = require('../../../utils/phone');
const { fail, parseBody } = require('../../../utils/request');
const { isBlocked } = require('../../../utils/blocklist');
const { allow } = require('../../../utils/rate-limit');
const { plainText } = require('../../../utils/text');
const { sendReference } = require('../../../utils/sms');

const UID = 'api::help-request.help-request';
// No 0/O or 1/I/L: codes are read out and typed on basic phones.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

const text = (min, max) => z.string().max(max).transform(plainText).pipe(z.string().min(min));
const schema = z.strictObject({
  phone: z.string().max(30).transform(normalisePhone).pipe(z.string()),
  verificationToken: z.string().min(20).max(100),
  language: z.enum(['en', 'fr', 'sw', 'ar']),
  practiceArea: z.string().min(1).max(40),
  description: text(10, 2000),
  location: text(0, 120).optional(),
  consentGiven: z.literal(true),
});

async function newReferenceCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = `UA-${Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;
    if (!(await strapi.db.query(UID).count({ where: { referenceCode: code } }))) return code;
  }
  throw new Error('Could not generate a reference code');
}

module.exports = {
  async create(ctx) {
    const data = parseBody(ctx, schema);
    if (!data) return;
    const ip = ctx.request.ip;
    const { phone, verificationToken, practiceArea, ...fields } = data;
    if (await isBlocked(strapi, { phone, ip })) return fail(ctx, 403, 'not_accepted');

    const verifications = strapi.db.query('api::phone-verification.phone-verification');
    const verification = await verifications.findOne({
      where: {
        phoneHash: hashPhone(phone),
        tokenHash: hash(`token:${verificationToken}`),
        expiresAt: { $gt: new Date() },
      },
    });
    if (!verification) return fail(ctx, 403, 'phone_not_confirmed');

    const area = await strapi
      .documents('api::practice-area.practice-area')
      .findOne({ documentId: practiceArea });
    if (!area) return fail(ctx, 400, 'invalid', ['practiceArea']);

    const limits = strapi.config.get('abuse');
    const since = new Date(Date.now() - limits.requestsPerPhone.windowMs);
    const recent = await strapi.db
      .query(UID)
      .count({ where: { contactPhone: phone, createdAt: { $gt: since } } });
    if (recent >= limits.requestsPerPhone.max || !allow(`request-ip:${ip}`, limits.requestsPerIp)) {
      return fail(ctx, 429, 'too_many');
    }

    // Use up the confirmation first, so it cannot create two requests.
    const { count } = await verifications.deleteMany({ where: { id: verification.id } });
    if (count !== 1) return fail(ctx, 403, 'phone_not_confirmed');

    const now = new Date();
    const record = await strapi.documents(UID).create({
      data: {
        ...fields,
        practiceArea,
        contactPhone: phone,
        channel: 'web',
        status: 'new',
        referenceCode: await newReferenceCode(),
        consentAt: now,
        phoneVerified: true,
        phoneVerifiedAt: now,
      },
    });
    // The request is saved either way, and the code is also shown on screen.
    sendReference(phone, record.referenceCode, record.language).catch((error) =>
      strapi.log.error(`Reference SMS not sent: ${error.message}`)
    );
    ctx.set('Cache-Control', 'no-store');
    ctx.status = 201;
    ctx.body = { data: { referenceCode: record.referenceCode, status: record.status } };
  },
};
