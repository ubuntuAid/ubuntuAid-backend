'use strict';

/** Who can read which help request. */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');

const HELP = 'api::help-request.help-request';
const requests = {};
const providers = {};
let app;
let users;

before(async () => {
  app = await start('access');
  const team = await app.admin('ubuntuaid-team');

  const logins = {};
  for (const name of ['lawyer', 'other', 'waiting', 'unlinked']) {
    logins[name] = await app.user(name, 'provider');
  }
  providers.a = await app.provider('a', { verifiedBy: team.id, user: logins.lawyer.id });
  providers.b = await app.provider('b', { verifiedBy: team.id, user: logins.other.id });
  await app.provider('waiting', { user: logins.waiting.id });

  const organisation = await app.strapi
    .documents('api::organisation.organisation')
    .create({ data: { name: 'Test org' } });
  const organisationId = await app.rowId('api::organisation.organisation', organisation.documentId);

  const create = (key, data) =>
    app.strapi.documents(HELP).create({
      data: {
        referenceCode: `UA-TEST-${key}`,
        channel: 'web',
        language: 'en',
        description: `fake description ${key}`,
        contactPhone: '+256700000000',
        ...data,
      },
    });
  requests.a = await create('a', {
    assignedProvider: providers.a.documentId,
    organisation: organisation.documentId,
  });
  requests.b = await create('b', { assignedProvider: providers.b.documentId });
  requests.unassigned = await create('u', { organisation: organisation.documentId });

  users = {
    ...logins,
    partner: await app.user('partner', 'partner', { organisation: organisationId }),
    ordinary: await app.user('ordinary', 'authenticated', { organisation: organisationId }),
  };
});

after(() => app?.stop());

const list = (user, query = '') => app.call('GET', `/api/my/help-requests${query}`, { token: user?.jwt });
const one = (user, request) =>
  app.call('GET', `/api/my/help-requests/${request.documentId}`, { token: user?.jwt });
const references = (response) => response.body.data.map((r) => r.referenceCode).sort();

test('a verified provider sees only requests assigned to them', async () => {
  const response = await list(users.lawyer);
  assert.equal(response.status, 200);
  assert.deepEqual(references(response), ['UA-TEST-a']);
  assert.equal(response.body.data[0].status, 'assigned');
  assert.equal(response.body.data[0].contactPhone, '+256700000000');
  assert.equal((await one(users.lawyer, requests.a)).status, 200);
});

test("a provider cannot see another provider's request or an unassigned one", async () => {
  assert.equal((await one(users.lawyer, requests.b)).status, 404);
  assert.equal((await one(users.lawyer, requests.unassigned)).status, 404);
  const query = '?filters[referenceCode]=UA-TEST-b&populate=*&fields[0]=contactPhone';
  assert.deepEqual(references(await list(users.lawyer, query)), ['UA-TEST-a']);
});

test("a partner sees their organisation's requests without contact details", async () => {
  const response = await list(users.partner);
  assert.deepEqual(references(response), ['UA-TEST-a', 'UA-TEST-u']);
  for (const record of response.body.data) {
    for (const field of ['contactPhone', 'description', 'location', 'triageNotes']) {
      assert.equal(field in record, false, field);
    }
  }
  assert.equal((await one(users.partner, requests.b)).status, 404);
});

test('pending providers, unlinked users, other roles and API tokens get nothing', async () => {
  const apiToken = await app.strapi
    .service('admin::api-token')
    .create({ name: 'test', description: 'test', type: 'full-access', lifespan: null });
  for (const user of [users.waiting, users.unlinked, users.ordinary, undefined, { jwt: apiToken.accessKey }]) {
    for (const response of [await list(user), await one(user, requests.a)]) {
      assert.ok([401, 403].includes(response.status), `answered ${response.status}`);
    }
  }
});

test('there are no core help-request read routes or permissions', async () => {
  for (const token of [undefined, users.lawyer.jwt, users.partner.jwt]) {
    for (const url of ['/api/help-requests', `/api/help-requests/${requests.a.documentId}`]) {
      assert.ok([404, 405].includes((await app.call('GET', url, { token })).status), url);
    }
  }
  const granted = await app.strapi.db.query('plugin::users-permissions.permission').count({
    where: { action: { $startsWith: 'api::help-request.help-request.' } },
  });
  assert.equal(granted, 0);
  const others = await app.strapi.db.query('admin::permission').count({
    where: {
      subject: HELP,
      role: { code: { $in: ['ubuntuaid-partner-admin', 'strapi-editor', 'strapi-author'] } },
    },
  });
  assert.equal(others, 0);
});

test('users cannot link themselves or read their links back', async () => {
  const registered = await app.call('POST', '/api/auth/local/register', {
    body: {
      username: 'intruder',
      email: 'intruder@example.test',
      password: app.password,
      organisation: 1,
    },
  });
  assert.equal(registered.status, 400);
  const me = await app.call('GET', '/api/users/me?populate=*', { token: users.partner.jwt });
  assert.equal('organisation' in (me.body ?? {}), false);
});

test('suspending a provider cuts access at once', async () => {
  await app.strapi.documents('api::provider.provider').update({
    documentId: providers.a.documentId,
    data: { verificationStatus: 'suspended' },
  });
  assert.equal((await list(users.lawyer)).status, 403);
});
