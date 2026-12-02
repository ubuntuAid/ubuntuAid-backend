'use strict';

/**
 * `find` permission also allows `?status=draft`, which would show unpublished
 * (unreviewed) content to anyone. Only API tokens may ask for drafts.
 */
module.exports = () => async (ctx, next) => {
  if (ctx.state.auth?.strategy?.name !== 'api-token') {
    const { publicationState, publicationFilter, hasPublishedVersion, ...query } = ctx.query;
    ctx.query = { ...query, status: 'published' };
  }
  await next();
};
