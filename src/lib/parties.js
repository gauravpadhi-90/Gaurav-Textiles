// Parties and their rates. A party: { id, name, gstin, address, group, itemRates }
//   itemRates: { itemKey: [{ from, rate, at, by }] }  one list per item, oldest first.
// A rate counts from its date on, until a newer one starts. There is no rate for "all items":
// a party with no rate for an item gets none, and its bill waits until one is set.
// Old records kept quality rates as qualityRates (same shape); they are read the same way.
// Old party-wide rates ("all qualities") are no longer used.

import { lineAmount } from './money.js';

const squash = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

export const cleanName = (s) => squash(s).slice(0, 80);
export const cleanGroup = (s) => squash(s).slice(0, 60);
export const nameKey = (s) => squash(s).toLowerCase();
export const sameName = (a, b) => !!nameKey(a) && nameKey(a) === nameKey(b);

export function cleanGstin(s) {
  return squash(s).toUpperCase().replace(/\s+/g, '').slice(0, 15);
}

// A GSTIN is 15 characters: 2-digit state code, PAN (5 letters, 4 digits, 1 letter), entity, Z, check.
export const gstinOk = (g) => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g || '');

// Gujarat is state 24. A party in another state is billed IGST instead of CGST + SGST.
export const HOME_STATE = '24';
export const stateOf = (gstin) => (/^\d{2}/.test(gstin || '') ? gstin.slice(0, 2) : HOME_STATE);

const byFrom = (a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0);

function pick(list, date) {
  let found = null;
  for (const r of [...(list || [])].sort(byFrom)) if (r.from <= date) found = r;
  return found;
}

// Every item rate list of a party, old quality rates included: { itemKey: [rates] }.
export function rateLists(party) {
  const out = {};
  for (const [k, list] of Object.entries((party && party.qualityRates) || {})) out[k] = [...list];
  for (const [k, list] of Object.entries((party && party.itemRates) || {})) out[k] = [...list];
  for (const k of Object.keys(out)) out[k].sort(byFrom);
  return out;
}

// The rate a party pays for an item on a date: { from, rate, at, by } or null when none is set.
export function rateRecord(party, item, date) {
  if (!party) return null;
  return pick(rateLists(party)[nameKey(item)], date);
}

export function rateOn(party, item, date) {
  const r = rateRecord(party, item, date);
  return r ? Number(r.rate) : null;
}

// Rate and amount (paise) of one lot. A lot copied from a Vyapar bill keeps the rate and amount
// of that bill (0 too); any other lot uses the party's rate on the challan date.
export function lotMoney(party, lot, date) {
  const rate = lot.rate != null ? Number(lot.rate) : rateOn(party, lot.quality, date);
  if (rate == null) return { rate: null, amount: null };
  const saved = lot.rate != null && lot.amount != null;
  return { rate, amount: saved ? Number(lot.amount) : lineAmount(Number(lot.meters) || 0, rate) };
}

// A rate list with a new rate from a date (one already from that date is replaced), oldest first.
export function withRate(list, from, rate, extra = {}) {
  return (list || [])
    .filter((r) => r.from !== from)
    .concat({ from, rate: Math.round(Number(rate) * 100) / 100, ...extra })
    .sort(byFrom);
}

export function findParty(parties, name) {
  return (parties || []).find((p) => sameName(p.name, name)) || null;
}

export function byName(a, b) {
  return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
}

// Group names in use, sorted.
export function groupsOf(parties) {
  const m = new Map();
  for (const p of parties || []) if (p.group && !m.has(nameKey(p.group))) m.set(nameKey(p.group), p.group);
  return [...m.values()].sort((a, b) => a.localeCompare(b));
}
