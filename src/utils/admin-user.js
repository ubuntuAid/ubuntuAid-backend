'use strict';

const { errors } = require('@strapi/utils');

const TEAM_ROLE = 'ubuntuaid-team';
const TRUSTED = [TEAM_ROLE, 'strapi-super-admin'];

/** The signed-in admin panel user behind this request, if there is one. */
function actingAdmin() {
  const state = strapi.requestContext.get()?.state;
  return state?.auth?.strategy?.name === 'admin' ? state.user : null;
}

const isTeam = (admin) => admin.roles?.some((role) => TRUSTED.includes(role.code)) ?? false;

/**
 * What a to-one relation will point to after a write, given the value passed to
 * the database layer. Returns a row id or null.
 */
function relationAfter(value, current) {
  const id = (item) => (item && typeof item === 'object' ? item.id : item) ?? null;
  if (value === undefined) return id(current);
  if (value === null) return null;
  if (Array.isArray(value)) return id(value[0]);
  if (typeof value !== 'object') return value;
  if (value.set !== undefined) return id([value.set].flat()[0]);
  const connect = [value.connect ?? []].flat();
  if (connect.length) return id(connect[0]);
  if ([value.disconnect ?? []].flat().length) return null;
  return value.id ?? id(current);
}

const refuse = (message) => {
  throw new errors.ApplicationError(message);
};

module.exports = { TEAM_ROLE, actingAdmin, isTeam, relationAfter, refuse };
