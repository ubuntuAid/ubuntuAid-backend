'use strict';

/** Who can read which help request. Uses a throwaway database and fake data. */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

// Set before Strapi reads .env, which does not override existing variables.
process.env.DATABASE_CLIENT = 'sqlite';
process.env.DATABASE_FILENAME = '.tmp/test.db';
const database = path.join(__dirname, '..', '.tmp', 'test.db');

const { createStrapi, compileStrapi } = require('@strapi/strapi');

const password = randomBytes(18).toString('base64url');
const requests = {};
const jwt = {};
let strapi;
let base;

async function get(url, token) {
  const response = await fetch(`${base}${url}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function post(url, data) {
  const response = await fetch(`${base}${url}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return { status: response.status, body: await response.json() };
}

async function signIn(username, roleType, links = {}) {
  const role = await strapi.db
    .query('plugin::users-permissions.role')
    .findOne({ where: { type: roleType } });
  await strapi
    .plugin('users-permissions')
    .service('user')
    .add({
      username,
      email: `${username}@example.test`,
      password,
      provider: 'local',
      confirmed: true,
      role: role.id,
      ...links,
    });
  const { body } = await post('/api/auth/local', { identifier: username, password });
  jwt[username] = body.jwt;
  assert.ok(jwt[username], `${username} could not sign in`);
}

before(async () => {
  fs.rmSync(database, { force: true });
  strapi = await createStrapi(await compileStrapi()).load();
  strapi.log.level = 'error';
  assert.equal(path.resolve(strapi.config.get('database.connection.connection.filename')), database);
  strapi.server.mount();
  await new Promise((resolve) => strapi.server.httpServer.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${strapi.server.httpServer.address().port}`;

  const rowId = async (uid, documentId) =>
    (await strapi.db.query(uid).findOne({ where: { documentId } })).id;
  const links = {};
  for (const key of ['a', 'b']) {
    const provider = await strapi
      .documents('api::provider.provider')
      .create({ data: { name: `Demo ${key}`, slug: `demo-${key}`, isDemo: true }, status: 'published' });
    const organisation = await strapi
      .documents('api::organisation.organisation')
      .create({ data: { name: `Demo org ${key}` } });
    requests[key] = await strapi.documents('api::help-request.help-request').create({
      data: {
        referenceCode: `UA-TEST-${key}`,
        channel: 'web',
        language: 'en',
        description: `fake description ${key}`,
        contactPhone: '+256700000000',
        assignedProvider: provider.documentId,
        organisation: organisation.documentId,
      },
    });
    links[key] = {
      providerProfile: await rowId('api::provider.provider', provider.documentId),
      organisation: await rowId('api::organisation.organisation', organisation.documentId),
    };
  }

  await signIn('lawyer', 'provider', { providerProfile: links.a.providerProfile });
  await signIn('partner', 'partner', { organisation: links.b.organisation });
  await signIn('unlinked', 'provider');
  await signIn('ordinary', 'authenticated', links.a);
});

after(async () => {
  await strapi?.destroy();
  fs.rmSync(database, { force: true });
});

const references = (response) => response.body.data.map((r) => r.referenceCode);

test('a provider sees only requests assigned to them, with contact details', async () => {
  const response = await get('/api/my/help-requests', jwt.lawyer);
  assert.equal(response.status, 200);
  assert.deepEqual(references(response), ['UA-TEST-a']);
  assert.equal(response.body.meta.pagination.total, 1);
  assert.equal(response.body.data[0].contactPhone, '+256700000000');
  assert.equal((await get(`/api/my/help-requests/${requests.a.documentId}`, jwt.lawyer)).status, 200);
  assert.equal((await get(`/api/my/help-requests/${requests.b.documentId}`, jwt.lawyer)).status, 404);
});

test("a partner sees only their organisation's requests, without contact details", async () => {
  const response = await get('/api/my/help-requests', jwt.partner);
  assert.equal(response.status, 200);
  assert.deepEqual(references(response), ['UA-TEST-b']);
  for (const field of ['contactPhone', 'description', 'location']) {
    assert.equal(field in response.body.data[0], false, field);
  }
  assert.equal((await get(`/api/my/help-requests/${requests.a.documentId}`, jwt.partner)).status, 404);
});

test('query parameters cannot widen the scope', async () => {
  const query = 'filters[referenceCode]=UA-TEST-b&populate=*&fields[0]=contactPhone';
  assert.deepEqual(references(await get(`/api/my/help-requests?${query}`, jwt.lawyer)), ['UA-TEST-a']);
});

test('no link, the wrong role, no sign-in or an API token get nothing', async () => {
  const apiToken = await strapi
    .service('admin::api-token')
    .create({ name: 'test', description: 'test', type: 'full-access', lifespan: null });
  for (const token of [jwt.unlinked, jwt.ordinary, undefined, apiToken.accessKey]) {
    for (const url of ['/api/my/help-requests', `/api/my/help-requests/${requests.a.documentId}`]) {
      const { status } = await get(url, token);
      assert.ok(status === 401 || status === 403, `${url} answered ${status}`);
    }
  }
});

test('there are no core help-request routes or permissions', async () => {
  for (const token of [undefined, jwt.lawyer, jwt.partner]) {
    assert.equal((await get('/api/help-requests', token)).status, 404);
    assert.equal((await get(`/api/help-requests/${requests.a.documentId}`, token)).status, 404);
  }
  const granted = await strapi.db.query('plugin::users-permissions.permission').count({
    where: { action: { $startsWith: 'api::help-request.help-request.' } },
  });
  assert.equal(granted, 0);
  const admin = await strapi.db.query('admin::permission').count({
    where: { subject: 'api::help-request.help-request', role: { code: 'ubuntuaid-partner-admin' } },
  });
  assert.equal(admin, 0);
});

test('users cannot give themselves a link, or read it back', async () => {
  const registered = await post('/api/auth/local/register', {
    username: 'intruder',
    email: 'intruder@example.test',
    password,
    organisation: 1,
    providerProfile: 1,
  });
  assert.equal(registered.status, 400);
  const me = await get('/api/users/me?populate=*', jwt.lawyer);
  assert.equal('providerProfile' in (me.body ?? {}), false);
  assert.equal('organisation' in (me.body ?? {}), false);
});

test('only API tokens can ask for drafts', async () => {
  await strapi.documents('api::provider.provider').create({ data: { name: 'Draft', slug: 'draft-only' } });
  for (const token of [undefined, jwt.lawyer]) {
    const { body } = await get('/api/providers?status=draft&filters[slug]=draft-only', token);
    assert.deepEqual(body.data, []);
  }
});

test('republishing a provider keeps their access', async () => {
  const documents = strapi.documents('api::provider.provider');
  const { documentId } = await documents.findFirst({ filters: { slug: 'demo-a' } });
  for (let i = 0; i < 2; i += 1) {
    await documents.update({ documentId, data: { verified: true } });
    await documents.publish({ documentId });
  }
  assert.deepEqual(references(await get('/api/my/help-requests', jwt.lawyer)), ['UA-TEST-a']);
});
