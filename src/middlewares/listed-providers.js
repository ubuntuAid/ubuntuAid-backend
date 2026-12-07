'use strict';

/**
 * The content API shows verified providers only, to every caller. Demo profiles
 * can never be verified; SHOW_DEMO_PROVIDERS lists them outside production.
 */
module.exports = () => async (ctx, next) => {
  const demo = process.env.SHOW_DEMO_PROVIDERS === 'true' && process.env.NODE_ENV !== 'production';
  const verified = { verificationStatus: { $eq: 'verified' }, isDemo: { $eq: false } };
  const listed = demo ? { $or: [verified, { isDemo: { $eq: true } }] } : verified;
  const { filters } = ctx.query;
  ctx.query = { ...ctx.query, filters: filters ? { $and: [filters, listed] } : listed };
  await next();
};
