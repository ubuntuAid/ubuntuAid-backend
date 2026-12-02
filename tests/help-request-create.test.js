'use strict';

/** The no-account path: phone confirmation, creation, limits and the blocklist. */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');

const HELP = 'api::help-request.help-request';
const VERIFICATION = 'api::phone-verification.phone-verification';
let app;
let area;
let lastCode;
let lastMessage;
let phones = 0;
let addresses = 0;
const originalLog = console.log;

before(async () => {
  app = await start('create');
  area = await app.strapi
    .documents('api::practice-area.practice-area')
    .create({ data: { name: 'Test area', slug: 'test-area' } });
  console.log = (...args) => {
    const match = String(args[0]).match(/^\[dev SMS\] code for …\d{4}: (\d{6})$/);
    const message = String(args[0]).match(/^\[dev SMS\] to …\d{4}: (.*)$/);
    if (match) lastCode = match[1];
    else if (message) lastMessage = message[1];
    else originalLog(...args);
  };
});

after(async () => {
  console.log = originalLog;
  await app?.stop();
});

const newPhone = () => `+25670000${String((phones += 1)).padStart(4, '0')}`;
// Each caller gets its own address, as passed on by the web app.
const from = (ip = `198.51.100.${(addresses += 1)}`) => ({
  'x-ubuntuaid-client-ip': ip,
  'x-ubuntuaid-proxy-secret': 'test-proxy-secret',
});
const post = (url, data, headers = from()) => app.call('POST', `/api/${url}`, { data, headers });

async function confirmedToken(phone) {
  assert.equal((await post('phone-verifications', { phone })).status, 202);
  const confirmed = await post('phone-verifications/confirm', { phone, code: lastCode });
  assert.equal(confirmed.status, 200);
  return confirmed.body.data.verificationToken;
}

const request = (phone, verificationToken, extra = {}) => ({
  phone,
  verificationToken,
  language: 'en',
  practiceArea: area.documentId,
  description: 'A fake problem used only in this test.',
  consentGiven: true,
  ...extra,
});

const count = (phone) => app.strapi.db.query(HELP).count({ where: { contactPhone: phone } });

test('creation fails without a confirmed phone', async () => {
  const phone = newPhone();
  const invented = 'x'.repeat(43);
  assert.equal((await post('help-requests', request(phone, invented))).status, 403);
  await post('phone-verifications', { phone });
  assert.equal((await post('help-requests', request(phone, invented))).status, 403);
  assert.equal((await post('help-requests', request(phone, undefined))).status, 400);

  // A token belongs to the phone that confirmed it.
  const token = await confirmedToken(newPhone());
  assert.equal((await post('help-requests', request(phone, token))).status, 403);
  assert.equal(await count(phone), 0);
});

test('a confirmed phone creates one request and gets no private fields back', async () => {
  const phone = newPhone();
  const token = await confirmedToken(phone);
  const response = await post(
    'help-requests',
    request(phone, token, {
      description: 'Hello <script>alert(1)</script><b>there</b>, a <img src=x onerror=1> fake case',
      location: 'Kampala',
    })
  );
  assert.equal(response.status, 201);
  assert.deepEqual(Object.keys(response.body.data).sort(), ['referenceCode', 'status']);
  assert.match(response.body.data.referenceCode, /^UA-[2-9A-HJKMNP-Z]{4}$/);
  assert.equal(response.body.data.status, 'new');
  assert.ok(lastMessage.includes(response.body.data.referenceCode));
  assert.ok(lastMessage.includes('http://localhost:3000/en/help/status'));
  assert.equal(lastMessage.includes('fake case'), false);

  const record = await app.strapi.db.query(HELP).findOne({ where: { contactPhone: phone } });
  assert.equal(record.description, 'Hello there, a  fake case');
  assert.equal(record.phoneVerified, true);
  assert.equal(record.channel, 'web');

  // The confirmation is used up and deleted.
  assert.equal((await post('help-requests', request(phone, token))).status, 403);
});

test('callers cannot set server fields, and errors do not echo input', async () => {
  const phone = newPhone();
  const token = await confirmedToken(phone);
  const response = await post('help-requests', request(phone, token, { status: 'assigned' }));
  assert.equal(response.status, 400);
  assert.equal(JSON.stringify(response.body).includes(phone), false);
  const noConsent = await post('help-requests', request(phone, token, { consentGiven: false }));
  assert.deepEqual(noConsent.body.error.fields, ['consentGiven']);
});

test('codes are stored hashed, stop after 5 attempts and expire', async () => {
  const phone = newPhone();
  await post('phone-verifications', { phone });
  const code = lastCode;
  const stored = JSON.stringify(await app.strapi.db.query(VERIFICATION).findMany());
  assert.equal(stored.includes(phone), false);
  assert.equal(stored.includes(`"${code}"`), false);

  const wrong = code === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await post('phone-verifications/confirm', { phone, code: wrong })).status, 400);
  }
  assert.equal((await post('phone-verifications/confirm', { phone, code })).status, 400);

  const late = newPhone();
  await post('phone-verifications', { phone: late });
  await app.strapi.db
    .query(VERIFICATION)
    .updateMany({ where: {}, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await post('phone-verifications/confirm', { phone: late, code: lastCode })).status, 400);
});

test('code requests are limited per phone and per address', async () => {
  const phone = newPhone();
  for (let i = 0; i < 3; i += 1) assert.equal((await post('phone-verifications', { phone })).status, 202);
  assert.equal((await post('phone-verifications', { phone })).status, 429);

  const sameAddress = from('203.0.113.7');
  const { max } = app.strapi.config.get('abuse').codesPerIp;
  for (let i = 0; i < max; i += 1) {
    assert.equal((await post('phone-verifications', { phone: newPhone() }, sameAddress)).status, 202);
  }
  assert.equal((await post('phone-verifications', { phone: newPhone() }, sameAddress)).status, 429);
});

test('a forwarded address is ignored without the shared secret', async () => {
  const { codesPerIp } = app.strapi.config.get('abuse');
  app.strapi.config.set('abuse.codesPerIp', { ...codesPerIp, max: 1 });
  const spoof = (ip) => ({ 'x-ubuntuaid-client-ip': ip, 'x-ubuntuaid-proxy-secret': 'wrong' });
  assert.equal((await post('phone-verifications', { phone: newPhone() }, spoof('192.0.2.1'))).status, 202);
  assert.equal((await post('phone-verifications', { phone: newPhone() }, spoof('192.0.2.2'))).status, 429);
  app.strapi.config.set('abuse.codesPerIp', codesPerIp);
});

test('requests are limited per phone per day', async () => {
  const phone = newPhone();
  for (let i = 0; i < 3; i += 1) {
    // Confirm directly, so this test is not stopped by the code limit first.
    const token = await tokenWithoutSms(phone);
    assert.equal((await post('help-requests', request(phone, token))).status, 201);
  }
  const token = await tokenWithoutSms(phone);
  assert.equal((await post('help-requests', request(phone, token))).status, 429);
  assert.equal(await count(phone), 3);
});

async function tokenWithoutSms(phone) {
  const { hash, hashPhone } = require('../src/utils/phone');
  const token = `test-token-${Math.random().toString(36).slice(2)}-padding`;
  await app.strapi.db.query(VERIFICATION).create({
    data: {
      phoneHash: hashPhone(phone),
      tokenHash: hash(`token:${token}`),
      expiresAt: new Date(Date.now() + 60000),
      attempts: 1,
    },
  });
  return token;
}

test('blocked numbers and address ranges are refused', async () => {
  const blocked = app.strapi.documents('api::blocked-contact.blocked-contact');
  const phone = newPhone();
  const token = await tokenWithoutSms(phone);
  const entry = await blocked.create({ data: { phone, reason: 'Test' } });
  assert.equal(entry.phone, `…${phone.slice(-4)}`);
  assert.equal(JSON.stringify(entry).includes(phone), false);
  assert.equal((await post('phone-verifications', { phone })).status, 403);
  assert.equal((await post('help-requests', request(phone, token))).status, 403);
  assert.equal(await count(phone), 0);

  await blocked.create({ data: { ipRange: '203.0.113.128/25', reason: 'Test' } });
  const inside = from('203.0.113.200');
  assert.equal((await post('phone-verifications', { phone: newPhone() }, inside)).status, 403);

  const expired = newPhone();
  await blocked.create({ data: { phone: expired, reason: 'Test', until: new Date(Date.now() - 1000) } });
  assert.equal((await post('phone-verifications', { phone: expired })).status, 202);

  await assert.rejects(blocked.create({ data: { reason: 'Nothing to block' } }));
  await assert.rejects(blocked.create({ data: { ipRange: '0.0.0.0/0', reason: 'Too wide' } }));
});
