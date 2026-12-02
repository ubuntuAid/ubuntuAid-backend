'use strict';

const { randomInt, randomBytes, timingSafeEqual } = require('node:crypto');
const { z } = require('zod');
const { normalisePhone, hash, hashPhone } = require('../../../utils/phone');
const { clientIp, fail, parseBody } = require('../../../utils/request');
const { isBlocked } = require('../../../utils/blocklist');
const { allow } = require('../../../utils/rate-limit');
const { sendCode } = require('../../../utils/sms');

const UID = 'api::phone-verification.phone-verification';
const TABLE = 'phone_verifications';
const CODE_MINUTES = 10;
const TOKEN_MINUTES = 30;
const MAX_ATTEMPTS = 5;

const phone = z.string().max(30).transform(normalisePhone).pipe(z.string());
const sendSchema = z.strictObject({ phone, language: z.enum(['en', 'fr', 'sw', 'ar']).default('en') });
const confirmSchema = z.strictObject({ phone, code: z.string().regex(/^\d{6}$/) });

const inMinutes = (minutes) => new Date(Date.now() + minutes * 60 * 1000);
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

module.exports = {
  async send(ctx) {
    const data = parseBody(ctx, sendSchema);
    if (!data) return;
    const ip = clientIp(ctx);
    if (await isBlocked(strapi, { phone: data.phone, ip })) return fail(ctx, 403, 'not_accepted');

    const limits = strapi.config.get('abuse');
    const phoneHash = hashPhone(data.phone);
    if (!allow(`code-ip:${ip}`, limits.codesPerIp) || !allow(`code:${phoneHash}`, limits.codesPerPhone)) {
      return fail(ctx, 429, 'too_many');
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const records = strapi.db.query(UID);
    await records.deleteMany({ where: { $or: [{ phoneHash }, { expiresAt: { $lt: new Date() } }] } });
    await records.create({
      data: {
        phoneHash,
        codeHash: hash(`code:${data.phone}:${code}`),
        expiresAt: inMinutes(CODE_MINUTES),
        attempts: 0,
      },
    });
    try {
      await sendCode(data.phone, code, data.language);
    } catch (error) {
      strapi.log.error(`SMS not sent: ${error.message}`);
      await records.deleteMany({ where: { phoneHash } });
      return fail(ctx, 503, 'sms_unavailable');
    }
    ctx.status = 202;
    ctx.body = { data: { expiresInSeconds: CODE_MINUTES * 60 } };
  },

  async confirm(ctx) {
    const data = parseBody(ctx, confirmSchema);
    if (!data) return;
    if (!allow(`confirm-ip:${clientIp(ctx)}`, strapi.config.get('abuse').confirmsPerIp)) {
      return fail(ctx, 429, 'too_many');
    }

    const records = strapi.db.query(UID);
    const record = await records.findOne({
      where: {
        phoneHash: hashPhone(data.phone),
        codeHash: { $notNull: true },
        expiresAt: { $gt: new Date() },
      },
    });
    // Count the attempt in one statement so parallel guesses cannot share it.
    const counted =
      record &&
      (await strapi.db
        .connection(TABLE)
        .where({ id: record.id })
        .andWhere('attempts', '<', MAX_ATTEMPTS)
        .increment('attempts', 1));
    if (!counted || !same(record.codeHash, hash(`code:${data.phone}:${data.code}`))) {
      return fail(ctx, 400, 'wrong_or_expired_code');
    }

    const token = randomBytes(32).toString('base64url');
    await records.update({
      where: { id: record.id },
      data: { codeHash: null, tokenHash: hash(`token:${token}`), expiresAt: inMinutes(TOKEN_MINUTES) },
    });
    ctx.set('Cache-Control', 'no-store');
    ctx.body = { data: { verificationToken: token, expiresInSeconds: TOKEN_MINUTES * 60 } };
  },
};
