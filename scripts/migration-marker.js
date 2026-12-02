'use strict';

/**
 * The migration marks what it creates with a private `legacyId`. A record that
 * someone has since saved in the admin panel (`updatedBy`) is theirs: the
 * migration never changes it again, whatever `isDemo` says.
 */
const untouchedByPeople = (record) => Boolean(record?.legacyId) && !record.updatedBy;

module.exports = { untouchedByPeople };
