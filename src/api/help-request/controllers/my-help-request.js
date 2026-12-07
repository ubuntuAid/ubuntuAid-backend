'use strict';

const { z } = require('zod');
const { fail, parseBody } = require('../../../utils/request');
const { allow } = require('../../../utils/rate-limit');
const { plainText } = require('../../../utils/text');
const { sendStatusUpdate } = require('../../../utils/sms');
const { maskPhone } = require('../../../utils/phone');

const UID = 'api::help-request.help-request';
const SUMMARY = ['referenceCode', 'channel', 'language', 'status', 'createdAt', 'closedAt'];
// Only the assigned provider needs to know who to contact and what happened.
const FIELDS = {
  provider: [...SUMMARY, 'description', 'contactPhone', 'location', 'providerNotes'],
  partner: SUMMARY,
};
// What a provider may do next. `closed` is final: the team reopens a case if needed.
const NEXT = {
  assigned: ['in_progress', 'closed'],
  in_progress: ['referred', 'closed'],
  referred: ['in_progress', 'closed'],
  closed: [],
};
const updateSchema = z
  .strictObject({
    status: z.enum(['in_progress', 'referred', 'closed']).optional(),
    providerNotes: z.string().max(4000).transform(plainText).pipe(z.string().max(2000)).optional(),
  })
  .refine((data) => data.status !== undefined || data.providerNotes !== undefined);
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

  async update(ctx) {
    const { role, filters } = ctx.state.helpRequestScope;
    if (role !== 'provider') return fail(ctx, 403, 'forbidden');
    const limits = strapi.config.get('abuse');
    if (!allow(`update:${ctx.state.user.id}`, limits.updatesPerProvider)) {
      return fail(ctx, 429, 'too_many');
    }
    const data = parseBody(ctx, updateSchema);
    if (!data) return;

    const documents = strapi.documents(UID);
    const record = await documents.findFirst({
      filters: { ...filters, documentId: ctx.params.documentId },
      populate: { ...populate, statusHistory: true },
    });
    if (!record) return ctx.notFound();
    if (data.status && !NEXT[record.status]?.includes(data.status)) {
      return fail(ctx, 409, 'invalid_transition');
    }

    const changes = {};
    if (data.providerNotes !== undefined) changes.providerNotes = data.providerNotes;
    if (data.status) {
      changes.status = data.status;
      changes.statusHistory = [
        ...(record.statusHistory ?? []).map(({ status, changedAt, note }) => ({ status, changedAt, note })),
        { status: data.status, changedAt: new Date() },
      ];
    }
    const updated = await documents.update({ documentId: record.documentId, data: changes, populate });

    if (data.status && record.contactPhone) {
      // Saved either way; the seeker can still check by reference code.
      sendStatusUpdate(record.contactPhone, record.referenceCode, data.status, record.language).catch(
        (error) => strapi.log.error(`Status SMS to ${maskPhone(record.contactPhone)} not sent: ${error.message}`)
      );
    }
    ctx.set('Cache-Control', 'no-store');
    ctx.body = { data: present(updated, role) };
  },
};
