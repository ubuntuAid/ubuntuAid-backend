'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { untouchedByPeople } = require('../scripts/migration-marker');

test('the migration only changes records it created and nobody has edited', () => {
  assert.equal(untouchedByPeople({ legacyId: 'lawyer:4', updatedBy: null }), true);
  // Edited in the admin, even though it is still flagged as demo.
  assert.equal(untouchedByPeople({ legacyId: 'lawyer:4', isDemo: true, updatedBy: { id: 1 } }), false);
  // Added by a person: no marker.
  assert.equal(untouchedByPeople({ isDemo: true, updatedBy: null }), false);
});

test('Arabic messages start in Arabic, so phones lay them out right to left', () => {
  const source = require('node:fs').readFileSync(require.resolve('../src/utils/sms'), 'utf8');
  const arabic = source.match(/^ {2}ar: .*=> `./gm);
  assert.equal(arabic.length, 2);
  for (const line of arabic) assert.match(line.at(-1), /\p{Script=Arabic}/u);
});
