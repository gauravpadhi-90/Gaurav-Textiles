// Parties and their rate per finish meter.
// A party: { id, name, gstin, address, rates: [{ from, rate }], qualityRates: { quality: [{ from, rate }] } }
// A rate counts from its date on, until a newer one starts. A quality rate, when there is one, beats
// the party's own rate for that quality.

const squash = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

export const cleanName = (s) => squash(s).slice(0, 80);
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

function pick(list, date) {
  let found = null;
  for (const r of [...(list || [])].sort((a, b) => (a.from < b.from ? -1 : 1))) if (r.from <= date) found = r;
  return found ? Number(found.rate) : null;
}

// The rate per meter for a party and quality on a date, or null when none is set yet.
export function rateOn(party, quality, date) {
  if (!party) return null;
  const q = party.qualityRates && party.qualityRates[nameKey(quality)];
  const byQuality = pick(q, date);
  if (byQuality != null) return byQuality;
  return pick(party.rates, date);
}

// A rate list with a new rate from a date (one already from that date is replaced), oldest first.
export function withRate(list, from, rate) {
  return (list || [])
    .filter((r) => r.from !== from)
    .concat({ from, rate: Math.round(Number(rate) * 100) / 100 })
    .sort((a, b) => (a.from < b.from ? -1 : 1));
}

export function findParty(parties, name) {
  return (parties || []).find((p) => sameName(p.name, name)) || null;
}

export function byName(a, b) {
  return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
}
