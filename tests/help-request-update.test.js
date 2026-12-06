'use strict';

/** A provider moving their own request along, and keeping private notes. */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');

const HELP = 'api::help-request.help-request';
const requests = {};
let app;
let users;

before(async () => {
  app = await start('update');
  const team = await app.admin('ubuntuaid-team');

  const logins = {};
  for (const name of ['lawyer', 'other', 'waiting']) logins[name] = await app.user(name, 'provider');
  const a = await app.provider('a', { verifiedBy: team.id, user: logins.lawyer.id });
  const b = await app.provider('b', { verifiedBy: team.id, user: logins.other.id });
  await app.provider('waiting', { user: logins.waiting.id });

  const create = (code, data) =>
    app.strapi.documents(HELP).create({
      data: {
        referenceCode: code,
        channel: 'web',
        language: 'en',
        description: 'fake description',
        contactPhone: '+256700004321',
        ...data,
      },
    });
  requests.mine = await create('UA-AAA2', { assignedProvider: a.documentId });
  requests.second = await create('UA-AAA3', { assignedProvider: a.documentId });
  requests.theirs = await create('UA-AAA4', { assignedProvider: b.documentId });
  requests.unassigned = await create('UA-AAA5', {});

  users = { ...logins, partner: await app.user('partner', 'partner') };
});

after(() => app?.stop());

const update = (user, request, data) =>
  app.call('POST', `/api/my/help-requests/${request.documentId}/update`, { token: user?.jwt, data });
const stored = (request) =>
  app.strapi.documents(HELP).findOne({ documentId: request.documentId, populate: { statusHistory: true } });

test('a provider moves their request on, keeps notes, and the seeker gets an SMS', async () => {
  const logged = [];
  const original = console.log;
  console.log = (...args) => logged.push(args.join(' '));
  let response;
  try {
    response = await update(users.lawyer, requests.mine, { status: 'in_progress', providerNotes: '<b>Called</b> client' });
    await new Promise((resolve) => setTimeout(resolve, 100));
  } finally {
    console.log = original;
  }
  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, 'in_progress');
  assert.equal(response.body.data.providerNotes, 'Called client');
  assert.ok(logged.some((line) => line.includes('UA-AAA2') && line.includes('working on your request')));

  const record = await stored(requests.mine);
  assert.equal(record.status, 'in_progress');
  assert.deepEqual(record.statusHistory.map((entry) => entry.status), ['in_progress']);

  const closed = await update(users.lawyer, requests.mine, { status: 'closed' });
  assert.equal(closed.status, 200);
  assert.ok((await stored(requests.mine)).closedAt);
});

test('notes can be saved without changing the status or sending an SMS', async () => {
  const response = await update(users.lawyer, requests.second, { providerNotes: 'Waiting for documents' });
  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, 'assigned');
  assert.equal((await stored(requests.second)).statusHistory.length, 0);
});

test('closed is final, and steps cannot be skipped', async () => {
  assert.equal((await update(users.lawyer, requests.mine, { status: 'in_progress' })).status, 409);
  assert.equal((await update(users.lawyer, requests.second, { status: 'referred' })).status, 409);
  assert.equal((await stored(requests.second)).status, 'assigned');
});

test('empty bodies, unknown fields and statuses a provider cannot set are refused', async () => {
  for (const data of [
    {},
    { status: 'new' },
    { status: 'assigned' },
    { status: 'in_progress', assignedProvider: 'x' },
    { providerNotes: 'x'.repeat(4001) },
  ]) {
    assert.equal((await update(users.lawyer, requests.second, data)).status, 400, JSON.stringify(data));
  }
});

test("a provider cannot touch another provider's or an unassigned request", async () => {
  assert.equal((await update(users.lawyer, requests.theirs, { providerNotes: 'x' })).status, 404);
  assert.equal((await update(users.lawyer, requests.unassigned, { providerNotes: 'x' })).status, 404);
  assert.equal((await stored(requests.theirs)).providerNotes ?? null, null);
});

test('pending providers, partners and anonymous callers cannot update', async () => {
  for (const user of [users.waiting, users.partner, undefined]) {
    const response = await update(user, requests.second, { providerNotes: 'x' });
    assert.ok([401, 403].includes(response.status), `answered ${response.status}`);
  }
});

test('notes never appear in the public status check', async () => {
  await update(users.lawyer, requests.second, { providerNotes: 'private note' });
  const response = await app.call('POST', '/api/help-request-status', {
    data: { referenceCode: 'UA-AAA3', phoneLast4: '4321' },
    headers: { 'x-ubuntuaid-proxy-secret': 'test-proxy-secret', 'x-ubuntuaid-client-ip': '203.0.113.9' },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(Object.keys(response.body.data), ['status']);
});
