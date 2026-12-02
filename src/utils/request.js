'use strict';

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

module.exports = { fail, parseBody };
