'use strict';

const UID = 'api::help-request.help-request';
const SUMMARY = ['referenceCode', 'channel', 'language', 'status', 'createdAt', 'closedAt'];
// Only the assigned provider needs to know who to contact and what happened.
const FIELDS = {
  provider: [...SUMMARY, 'description', 'contactPhone', 'location'],
  partner: SUMMARY,
};
const populate = { practiceArea: { fields: ['name', 'slug'] } };

// Built by hand so that nothing else on the record can slip into a response.
function present(record, role) {
  const data = { documentId: record.documentId };
  for (const field of FIELDS[role]) data[field] = record[field];
  const area = record.practiceArea;
  data.practiceArea = area ? { documentId: area.documentId, name: area.name, slug: area.slug } : null;
  return data;
}

// Client-supplied filters, fields and populate are ignored on purpose.
module.exports = {
  async find(ctx) {
    const { role, filters } = ctx.state.helpRequestScope;
    const page = Math.max(1, Number.parseInt(ctx.query.page, 10) || 1);
    const pageSize = 25;
    const documents = strapi.documents(UID);
    const records = await documents.findMany({
      filters,
      populate,
      sort: 'createdAt:desc',
      start: (page - 1) * pageSize,
      limit: pageSize,
    });
    const total = await documents.count({ filters });
    ctx.set('Cache-Control', 'no-store');
    ctx.body = {
      data: records.map((record) => present(record, role)),
      meta: { pagination: { page, pageSize, pageCount: Math.ceil(total / pageSize), total } },
    };
  },

  async findOne(ctx) {
    const { role, filters } = ctx.state.helpRequestScope;
    const record = await strapi.documents(UID).findFirst({
      filters: { ...filters, documentId: ctx.params.documentId },
      populate,
    });
    // Someone else's request looks exactly like a missing one.
    if (!record) return ctx.notFound();
    ctx.set('Cache-Control', 'no-store');
    ctx.body = { data: present(record, role) };
  },
};
