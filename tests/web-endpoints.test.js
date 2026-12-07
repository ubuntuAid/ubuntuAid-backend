'use strict';

/** Provider registration, a provider's own status, and the status check. */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');

const PROVIDER = 'api::provider.provider';
const USER = 'plugin::users-permissions.user';
let app;
let area;
let addresses = 0;

before(async () => {
  app = await start('web');
  area = await app.strapi
    .documents('api::practice-area.practice-area')
    .create({ data: { name: 'Test area', slug: 'test-area' } });
});

after(() => app?.stop());

const from = (ip = `198.51.100.${(addresses += 1)}`) => ({
  'x-ubuntuaid-client-ip': ip,
  'x-ubuntuaid-proxy-secret': 'test-proxy-secret',
});

const application = (email, extra = {}) => ({
  name: 'Test Applicant',
  type: 'lawyer',
  practiceAreas: [area.documentId],
  languages: ['en', 'sw'],
  district: 'Test district',
  country: 'UG',
  barNumber: 'TEST-1',
  phone: '+256700000001',
  email,
  bio: '<b>Fake</b> bio',
  password: app.password,
  consentToChecks: true,
  ...extra,
});
const register = (data, headers = from()) =>
  app.call('POST', '/api/provider-registrations', { data, headers });
const login = (identifier, headers = from()) =>
  app.call('POST', '/api/auth/local', {
    body: { identifier, password: app.password },
    headers,
  });

test('registering creates a pending, unlisted provider with its own login', async () => {
  const response = await register(application('applicant@example.test', { acceptsProBono: true }));
  assert.equal(response.status, 202);
  assert.deepEqual(response.body.data, { received: true });

  const record = await app.strapi.db
    .query(PROVIDER)
    .findOne({ where: { email: 'applicant@example.test' }, populate: ['user', 'locations'] });
  assert.equal(record.verificationStatus, 'pending');
  assert.equal(record.source, 'self-registered');
  assert.equal(record.bio, 'Fake bio');
  assert.ok(record.consentToChecksAt);
  assert.equal(record.acceptsProBono, true);
  assert.equal(record.user.email, 'applicant@example.test');
  assert.deepEqual((await app.call('GET', '/api/providers')).body.data, []);

  const session = await login('applicant@example.test');
  assert.equal(session.status, 200);
  const token = session.body.jwt;
  const mine = await app.call('GET', '/api/my/account', { token });
  assert.deepEqual(mine.body.data, {
    role: 'provider',
    provider: { name: 'Test Applicant', verificationStatus: 'pending' },
  });
  assert.equal((await app.call('GET', '/api/my/help-requests', { token })).status, 403);
});

test('a used email changes nothing and looks the same; bad input is refused', async () => {
  const users = await app.strapi.db.query(USER).count();
  const again = await register(application('applicant@example.test', { name: 'Someone Else' }));
  assert.equal(again.status, 202);
  assert.equal(await app.strapi.db.query(USER).count(), users);

  for (const extra of [
    { consentToChecks: false },
    { verificationStatus: 'verified' },
    { password: 'short' },
    { practiceAreas: ['nothing'] },
  ]) {
    assert.equal((await register(application('other@example.test', extra))).status, 400);
  }
  assert.equal(await app.strapi.db.query(USER).count(), users);
});

test('registrations and sign-ins are limited per visitor, not for the whole web app', async () => {
  const same = from('203.0.113.9');
  for (let i = 0; i < 10; i += 1) await login('nobody@example.test', same);
  assert.equal((await login('nobody@example.test', same)).status, 429);
  assert.equal((await login('applicant@example.test')).status, 200);

  const { max } = app.strapi.config.get('abuse').registrationsPerIp;
  for (let i = 0; i < max; i += 1) await register(application('applicant@example.test'), same);
  assert.equal((await register(application('applicant@example.test'), same)).status, 429);
});

test('the status check needs the code and the last 4 digits, and returns status only', async () => {
  await app.strapi.documents('api::help-request.help-request').create({
    data: {
      referenceCode: 'UA-7K3P',
      channel: 'web',
      language: 'en',
      contactPhone: '+256700004321',
      description: 'fake',
      status: 'rejected-as-abuse',
    },
  });
  const check = (referenceCode, phoneLast4) =>
    app.call('POST', '/api/help-request-status', { data: { referenceCode, phoneLast4 }, headers: from() });

  const found = await check('ua 7k3p', '4321');
  assert.equal(found.status, 200);
  assert.deepEqual(found.body.data, { status: 'closed' });
  assert.equal((await check('UA-7K3P', '0000')).status, 404);
  assert.equal((await check('UA-ZZZZ', '4321')).status, 404);
  // Guessing the digits is cut off, whatever address it comes from.
  for (let i = 0; i < 3; i += 1) await check('UA-7K3P', '1111');
  assert.equal((await check('UA-7K3P', '4321')).status, 429);
});

test('the account endpoint tells partners and other roles apart', async () => {
  const organisation = await app.strapi
    .documents('api::organisation.organisation')
    .create({ data: { name: 'Test org' } });
  const id = await app.rowId('api::organisation.organisation', organisation.documentId);
  const partner = await app.user('partnerperson', 'partner', { organisation: id });
  const lost = await app.user('noprofile', 'provider');
  const other = await app.user('ordinary', 'authenticated');
  const account = (user) => app.call('GET', '/api/my/account', { token: user?.jwt });

  assert.deepEqual((await account(partner)).body.data, {
    role: 'partner',
    organisation: { name: 'Test org' },
  });
  assert.deepEqual((await account(lost)).body.data, { role: 'other' });
  assert.equal((await account(other)).status, 403);
  assert.ok([401, 403].includes((await account()).status));
});

test('a password reset email links to the web app', async () => {
  const service = app.strapi.plugin('email').service('email');
  const original = service.send;
  let message;
  service.send = async (options) => {
    message = options;
  };
  try {
    const response = await app.call('POST', '/api/auth/forgot-password', {
      body: { email: 'applicant@example.test' },
      headers: from(),
    });
    assert.equal(response.status, 200);
  } finally {
    service.send = original;
  }
  assert.match(JSON.stringify(message), /localhost:3000\/reset-password\?code=/);
});
