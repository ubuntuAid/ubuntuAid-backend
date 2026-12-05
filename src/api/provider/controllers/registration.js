'use strict';

const { randomBytes } = require('node:crypto');
const { z } = require('zod');
const { normalisePhone } = require('../../../utils/phone');
const { fail, parseBody } = require('../../../utils/request');
const { isBlocked } = require('../../../utils/blocklist');
const { allow } = require('../../../utils/rate-limit');
const { plainText } = require('../../../utils/text');

const LANGUAGES = ['en', 'fr', 'sw', 'ar', 'so', 'am', 'ti', 'rw', 'rn', 'lg', 'ln'];

const text = (min, max) => z.string().max(max).transform(plainText).pipe(z.string().min(min));
const schema = z.strictObject({
  name: text(2, 120),
  type: z.enum(['lawyer', 'paralegal', 'organisation']),
  practiceAreas: z.array(z.string().min(1).max(40)).min(1).max(12),
  languages: z.array(z.enum(LANGUAGES)).min(1),
  district: text(2, 80),
  country: z.enum(['UG', 'KE']),
  barNumber: text(0, 60).optional(),
  phone: z.string().max(30).transform(normalisePhone).pipe(z.string()),
  email: z.string().max(120).trim().toLowerCase().pipe(z.email()),
  bio: text(0, 600).optional(),
  // bcrypt reads only the first 72 bytes.
  password: z.string().min(10).refine((value) => Buffer.byteLength(value) <= 72),
  acceptsProBono: z.boolean().optional(),
  consentToChecks: z.literal(true),
});

function newSlug(name) {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'provider'}-${randomBytes(3).toString('hex')}`;
}

module.exports = {
  async create(ctx) {
    const data = parseBody(ctx, schema);
    if (!data) return;
    const { ip } = ctx.request;
    if (await isBlocked(strapi, { phone: data.phone, ip })) return fail(ctx, 403, 'not_accepted');
    if (!allow(`registration-ip:${ip}`, strapi.config.get('abuse').registrationsPerIp)) {
      return fail(ctx, 429, 'too_many');
    }

    const areas = await strapi
      .documents('api::practice-area.practice-area')
      .findMany({ filters: { documentId: { $in: data.practiceAreas } } });
    if (areas.length !== new Set(data.practiceAreas).size) {
      return fail(ctx, 400, 'invalid', ['practiceAreas']);
    }

    const { password, email, district, country, consentToChecks, practiceAreas, ...profile } = data;
    const exists = await strapi.db
      .query('plugin::users-permissions.user')
      .count({ where: { $or: [{ email }, { username: email }] } });

    // An address already in use gets the same answer, so nobody can find out who
    // has registered. Nothing is created or changed in that case.
    if (!exists) {
      const role = await strapi.db
        .query('plugin::users-permissions.role')
        .findOne({ where: { type: 'provider' } });
      await strapi.db.transaction(async () => {
        const user = await strapi
          .plugin('users-permissions')
          .service('user')
          .add({ username: email, email, password, provider: 'local', confirmed: true, role: role.id });
        await strapi.documents('api::provider.provider').create({
          data: {
            ...profile,
            email,
            slug: newSlug(profile.name),
            practiceAreas,
            languages: [...new Set(profile.languages)],
            locations: [{ district, country }],
            user: user.id,
            verificationStatus: 'pending',
            source: 'self-registered',
            consentToChecksAt: new Date(),
          },
        });
      });
    }
    ctx.status = 202;
    ctx.body = { data: { received: true } };
  },
};
