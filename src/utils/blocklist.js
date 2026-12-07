'use strict';

const { BlockList, isIP } = require('node:net');
const { hashPhone } = require('./phone');

/** "1.2.3.4" or "1.2.3.0/24" (IPv4 or IPv6). Returns null if it is neither. */
function parseRange(value) {
  const [address, prefix, extra] = String(value).trim().split('/');
  const version = isIP(address);
  if (!version || prefix === '' || extra !== undefined) return null;
  const max = version === 4 ? 32 : 128;
  const bits = prefix === undefined ? max : Number(prefix);
  // A very wide range would shut out whole countries.
  const min = version === 4 ? 16 : 32;
  if (!Number.isInteger(bits) || bits < min || bits > max) return null;
  return { address, bits, family: `ipv${version}` };
}

async function isBlocked(strapi, { phone, ip }) {
  const entries = await strapi.db.query('api::blocked-contact.blocked-contact').findMany({
    where: { $or: [{ until: { $null: true } }, { until: { $gt: new Date() } }] },
  });
  const phoneHash = hashPhone(phone);
  const ranges = new BlockList();
  for (const entry of entries) {
    if (entry.phoneHash === phoneHash) return true;
    const range = entry.ipRange && parseRange(entry.ipRange);
    if (range) ranges.addSubnet(range.address, range.bits, range.family);
  }
  const version = isIP(ip);
  return version ? ranges.check(ip, `ipv${version}`) : false;
}

module.exports = { parseRange, isBlocked };
