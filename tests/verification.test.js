'use strict';

/** Who is publicly listed, who may verify, and the triage rules. */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');

const PROVIDER = 'api::provider.provider';
const HELP = 'api::help-request.help-request';
let app;
let team;
let partner;
const providers = {};

before(async () => {
  app = await start('verification');
  team = await app.admin('ubuntuaid-team');
  partner = await app.admin('ubuntuaid-partner-admin');
  providers.verified = await app.provider('verified', { verifiedBy: team.id, phone: '+256700000009' });
  for (const status of ['pending', 'rejected', 'suspended']) {
    providers[status] = await app.provider(status, { verificationStatus: status });
  }
  providers.demo = await app.provider('demo', { isDemo: true });
});

after(() => app?.stop());

const manage = (admin, documentId, body, query = '') =>
  app.call('PUT', `/content-manager/collection-types/${PROVIDER}/${documentId}${query}`, {
    token: admin.token,
    body,
  });
const read = (documentId) =>
  app.strapi.db
    .query(PROVIDER)
    .findOne({ where: { documentId }, populate: ['verifiedBy'] });

test('only verified providers are public', async () => {
  const apiToken = await app.strapi
    .service('admin::api-token')
    .create({ name: 'test', description: 'test', type: 'read-only', lifespan: null });
  for (const token of [undefined, apiToken.accessKey]) {
    const all = await app.call('GET', '/api/providers', { token });
    assert.deepEqual(all.body.data.map((p) => p.slug), ['verified']);
    // Contact details are for the team: visitors go through a help request.
    for (const field of ['phone', 'email']) assert.ok(!(field in all.body.data[0]), field);
    for (const key of ['pending', 'rejected', 'suspended', 'demo']) {
      const { documentId } = providers[key];
      assert.equal((await app.call('GET', `/api/providers/${documentId}`, { token })).status, 404, key);
      const bySlug = await app.call('GET', `/api/providers?filters[slug][$eq]=${key}`, { token });
      assert.deepEqual(bySlug.body.data, [], key);
    }
    const sneaky = await app.call('GET', '/api/providers?filters[$or][0][slug]=pending&status=draft', {
      token,
    });
    assert.deepEqual(sneaky.body.data, []);
  }
});

test('private provider fields never leave the public API', async () => {
  const { body } = await app.call('GET', '/api/providers?populate=*');
  for (const field of ['verificationNotes', 'verifiedBy', 'user', 'email', 'barNumber', 'source']) {
    assert.equal(field in body.data[0], false, field);
  }
});

test('"verified" is refused without verifiedBy and verifiedAt', async () => {
  const documents = app.strapi.documents(PROVIDER);
  const { documentId } = providers.pending;
  await assert.rejects(documents.update({ documentId, data: { verificationStatus: 'verified' } }));
  await assert.rejects(
    documents.update({ documentId, data: { verificationStatus: 'verified', verifiedBy: team.id } })
  );
  await assert.rejects(app.provider('shortcut', { verificationStatus: 'verified' }));
  await assert.rejects(documents.update({ documentId: providers.verified.documentId, data: { verifiedBy: null } }));
  await assert.rejects(app.provider('fake', { isDemo: true, verifiedBy: team.id }));
  assert.equal((await read(documentId)).verificationStatus, 'pending');
});

test('a partner cannot verify; the team can, and is recorded', async () => {
  const { documentId } = providers.pending;
  const refused = await manage(partner, documentId, { verificationStatus: 'verified' });
  assert.equal(refused.status, 403);
  assert.equal((await read(documentId)).verificationStatus, 'pending');

  const accepted = await manage(team, documentId, {
    verificationStatus: 'verified',
    verificationNotes: 'Test note',
    verifiedBy: { connect: [{ id: partner.id }] },
  });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  const record = await read(documentId);
  assert.equal(record.verificationStatus, 'verified');
  assert.equal(record.verifiedBy.id, team.id);
  assert.ok(record.verifiedAt);
});

test('adding a translation keeps a provider verified', async () => {
  const { documentId } = providers.verified;
  await app.strapi.documents(PROVIDER).update({
    documentId,
    locale: 'fr',
    data: { name: 'Test verified', slug: 'verified', bio: 'Test' },
  });
  const french = await app.call('GET', '/api/providers?locale=fr');
  assert.ok(french.body.data.some((p) => p.slug === 'verified'));
});

test('suspending and re-verifying applies to every language', async () => {
  const { documentId } = providers.verified;
  const rows = () =>
    app.strapi.db.query(PROVIDER).findMany({ where: { documentId }, populate: ['verifiedBy'] });
  assert.equal((await rows()).length, 2);

  for (const [status, listed] of [['suspended', false], ['verified', true]]) {
    const response = await manage(team, documentId, { verificationStatus: status }, '?locale=en');
    assert.equal(response.status, 200, JSON.stringify(response.body));
    for (const row of await rows()) {
      assert.equal(row.verificationStatus, status, `${row.locale} ${status}`);
    }
    for (const locale of ['en', 'fr']) {
      const { body } = await app.call('GET', `/api/providers?locale=${locale}`);
      assert.equal(body.data.some((p) => p.slug === 'verified'), listed, `${locale} ${status}`);
    }
  }
  for (const row of await rows()) assert.ok(row.verifiedBy, row.locale);
});

test('the team triages in the admin; only verified providers can be assigned', async () => {
  const request = await app.strapi.documents(HELP).create({
    data: { referenceCode: 'UA-TEST-t', channel: 'web', language: 'en', contactPhone: '+256700000000' },
  });
  const url = `/content-manager/collection-types/${HELP}/${request.documentId}`;
  const assign = async (key) =>
    app.call('PUT', url, {
      token: team.token,
      body: {
        assignedProvider: {
          connect: [{ id: await app.rowId(PROVIDER, providers[key].documentId) }],
          disconnect: [],
        },
      },
    });

  assert.equal((await assign('rejected')).status, 400);
  assert.equal((await assign('demo')).status, 400);
  const assigned = await assign('verified');
  assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
  const record = await app.strapi.db.query(HELP).findOne({
    where: { documentId: request.documentId },
    populate: ['assignedBy', 'triagedBy'],
  });
  assert.equal(record.status, 'assigned');
  assert.equal(record.assignedBy.id, team.id);
  assert.equal(record.triagedBy.id, team.id);

  const denied = await app.call('PUT', url, { token: partner.token, body: { status: 'closed' } });
  assert.equal(denied.status, 403);
});

test('the team has filtered lists with useful columns', async () => {
  for (const [uid, filter, column] of [
    [HELP, 'filters[$and][0][status][$eq]=new', 'referenceCode'],
    [PROVIDER, 'filters[$and][0][verificationStatus][$eq]=pending', 'verificationStatus'],
  ]) {
    const response = await app.call('GET', `/content-manager/collection-types/${uid}?${filter}`, {
      token: team.token,
    });
    assert.equal(response.status, 200, uid);
    const config = await app.call('GET', `/content-manager/content-types/${uid}/configuration`, {
      token: team.token,
    });
    const columns = config.body.data.contentType.layouts.list;
    assert.ok(columns.includes(column));
    for (const hidden of ['contactPhone', 'description']) assert.equal(columns.includes(hidden), false);
  }
});
