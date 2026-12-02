'use strict';

const { timingSafeEqual } = require('node:crypto');
const { isIP } = require('node:net');

/**
 * The web app calls these endpoints from its own server, so it passes the
 * visitor's address in a header, trusted only together with a shared secret.
 */
function clientIp(ctx) {
  const secret = process.env.WEB_PROXY_SECRET;
  const forwarded = ctx.get('x-ubuntuaid-client-ip');
  if (secret && isIP(forwarded)) {
    const given = Buffer.from(ctx.get('x-ubuntuaid-proxy-secret'));
    const expected = Buffer.from(secret);
    if (given.length === expected.length && timingSafeEqual(given, expected)) return forwarded;
  }
  return ctx.request.ip;
}

/** Error codes only: the web app translates them, and input is never echoed. */
function fail(ctx, status, code, fields) {
  ctx.status = status;
  ctx.body = { data: null, error: { status, code, ...(fields && { fields }) } };
}

/** Checks `{ data: … }` against a zod schema, answering 400 with field names only. */
function parseBody(ctx, schema) {
  const result = schema.safeParse(ctx.request.body?.data);
  if (result.success) return result.data;
  const fields = [...new Set(result.error.issues.map((issue) => issue.path.join('.') || 'data'))];
  fail(ctx, 400, 'invalid', fields);
  return null;
}

module.exports = { clientIp, fail, parseBody };
