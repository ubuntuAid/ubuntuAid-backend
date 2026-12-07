'use strict';

const { z } = require('zod');
const { fail, parseBody } = require('../../../utils/request');
const { allow } = require('../../../utils/rate-limit');

const schema = z.strictObject({
  // Accepts "ua 7k3p", "7K3P" and "UA-7K3P".
  referenceCode: z
    .string()
    .max(20)
    .transform((value) => value.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^UA(?=.{4}$)/, ''))
    .pipe(z.string().regex(/^[A-Z0-9]{4}$/))
    .transform((value) => `UA-${value}`),
  phoneLast4: z.string().regex(/^\d{4}$/),
});

module.exports = {
  async check(ctx) {
    const data = parseBody(ctx, schema);
    if (!data) return;
    const limits = strapi.config.get('abuse');
    if (
      !allow(`status-ip:${ctx.request.ip}`, limits.statusPerIp) ||
      !allow(`status-code:${data.referenceCode}`, limits.statusPerCode)
    ) {
      return fail(ctx, 429, 'too_many');
    }
    const record = await strapi.db
      .query('api::help-request.help-request')
      .findOne({ where: { referenceCode: data.referenceCode } });
    // One answer for "no such code" and "wrong digits".
    if (!record?.contactPhone.endsWith(data.phoneLast4)) return fail(ctx, 404, 'not_found');
    ctx.set('Cache-Control', 'no-store');
    // Status only. Someone rejected for abuse is just told it is closed.
    const status = record.status === 'rejected-as-abuse' ? 'closed' : record.status;
    ctx.body = { data: { status } };
  },
};
