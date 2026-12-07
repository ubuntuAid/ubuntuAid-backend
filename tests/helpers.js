'use strict';

/** Boots Strapi on a throwaway SQLite database, with fake data only. */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

const password = `Aa1-${randomBytes(18).toString('base64url')}`;

async function start(name) {
  // Set before Strapi reads .env, which does not override existing variables.
  Object.assign(process.env, {
    DATABASE_CLIENT: 'sqlite',
    DATABASE_FILENAME: `.tmp/test-${name}.db`,
    SMS_PROVIDER: 'console',
    SHOW_DEMO_PROVIDERS: 'false',
    PHONE_HASH_SECRET: randomBytes(32).toString('hex'),
    WEB_PROXY_SECRET: 'test-proxy-secret',
  });
  const database = path.join(__dirname, '..', '.tmp', `test-${name}.db`);
  fs.rmSync(database, { force: true });

  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  const strapi = await createStrapi(await compileStrapi()).load();
  strapi.log.level = 'error';
  assert.equal(path.resolve(strapi.config.get('database.connection.connection.filename')), database);
  strapi.server.mount();
  await new Promise((resolve) => strapi.server.httpServer.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${strapi.server.httpServer.address().port}`;

  async function call(method, url, { token, data, body, headers = {} } = {}) {
    const response = await fetch(`${base}${url}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
        ...headers,
      },
      body: JSON.stringify(body ?? (data && { data })),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  }

  /** An admin panel user with the given role, signed in. */
  async function admin(roleCode) {
    const role = await strapi.service('admin::role').findOne({ code: roleCode });
    const email = `${roleCode}@example.test`;
    const user = await strapi.service('admin::user').create({
      email,
      firstname: 'Test',
      lastname: roleCode,
      password,
      isActive: true,
      registrationToken: null,
      roles: [role.id],
    });
    const { body } = await call('POST', '/admin/login', { body: { email, password } });
    assert.ok(body?.data?.token, `admin ${roleCode} could not sign in`);
    return { id: user.id, token: body.data.token };
  }

  /** A web app (Users & Permissions) user, signed in. */
  async function user(username, roleType, extra = {}) {
    const role = await strapi.db
      .query('plugin::users-permissions.role')
      .findOne({ where: { type: roleType } });
    const record = await strapi
      .plugin('users-permissions')
      .service('user')
      .add({
        username,
        email: `${username}@example.test`,
        password,
        provider: 'local',
        confirmed: true,
        role: role.id,
        ...extra,
      });
    const { body } = await call('POST', '/api/auth/local', {
      body: { identifier: username, password },
    });
    assert.ok(body?.jwt, `${username} could not sign in`);
    return { id: record.id, jwt: body.jwt };
  }

  const rowId = async (uid, documentId) =>
    (await strapi.db.query(uid).findOne({ where: { documentId } })).id;

  /** A provider; "verified" ones are attributed to the given admin. */
  async function provider(slug, { verifiedBy, ...data } = {}) {
    return strapi.documents('api::provider.provider').create({
      data: {
        name: `Test ${slug}`,
        slug,
        ...(verifiedBy && { verificationStatus: 'verified', verifiedBy, verifiedAt: new Date() }),
        ...data,
      },
    });
  }

  async function stop() {
    await strapi.destroy();
    fs.rmSync(database, { force: true });
  }

  return { strapi, call, admin, user, rowId, provider, password, stop };
}

module.exports = { start };
