'use strict';

// Sliding window held in memory: counts reset on restart and are per instance.
// Move to a shared store before running more than one instance.
const hits = new Map();
const DAY = 24 * 60 * 60 * 1000;

/** Records an attempt and says whether it is within `max` per `windowMs`. */
function allow(key, { max, windowMs }) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
  const allowed = recent.length < max;
  if (allowed) recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10000) {
    for (const [other, times] of hits) {
      if (!times.length || now - times.at(-1) > DAY) hits.delete(other);
    }
  }
  return allowed;
}

module.exports = { allow };
