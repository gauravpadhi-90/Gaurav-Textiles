// Delivery challans. The paper challan stays; the same numbers are typed in here once.
// A challan: { id, no, date, party, lots: [{ lot, pch, quality, meters, rate?, amount?, gst? }], by, at,
//              bill?: { id, no, date, amount, fy?, taxable?, tax?, roundOff? }, deleted? }
//   rate, amount (paise), gst: only on lots copied from a Vyapar bill, as that bill has them
//   no      our delivery challan no. (CH No. on the bill)
//   lot     lot no. from the job card
//   pch     the party's own challan no. for that lot (P CH No. on the bill)
//   meters  finish meters of that lot (F.Meter on the bill)

import { cleanMeters } from './money.js';
import { cleanName, sameName, nameKey } from './parties.js';
import { isDate, fyOf } from './dates.js';

const squash = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

export const cleanNo = (s) => squash(s).slice(0, 20);
export const cleanQuality = (s) => squash(s).toUpperCase().slice(0, 40);

// Nos. compared without case, spaces or leading zeros (0263 = 263).
export const noKey = (s) =>
  squash(s).toLowerCase().replace(/\s+/g, '').replace(/\d+/g, (d) => d.replace(/^0+(?=\d)/, ''));

export const live = (list) => (list || []).filter((c) => !c.deleted);

export function totalMeters(c) {
  return Math.round((c.lots || []).reduce((s, l) => s + Number(l.meters || 0), 0) * 100) / 100;
}

// The next challan no.: one more than the highest plain number used so far. With a date, only
// challans of its financial year count. Nos. like 604-A or 560,560A are left out.
export function nextNo(list, date = '') {
  let max = 0;
  for (const c of live(list)) {
    if (date && fyOf(c.date) !== fyOf(date)) continue;
    const n = Number(String(c.no || '').replace(/\D/g, ''));
    if (Number.isFinite(n) && n > max && /^\d+$/.test(String(c.no || '').trim())) max = n;
  }
  return String(max + 1);
}

// With a date, only challans of its financial year count (nos. start again each year).
const inYear = (c, date) => !isDate(date) || fyOf(c.date) === fyOf(date);

export function sameNo(list, no, exceptId = '', date = '') {
  const k = noKey(no);
  if (!k) return null;
  return live(list).find((c) => c.id !== exceptId && inYear(c, date) && noKey(c.no) === k) || null;
}

// Another lot with the same lot no. on any challan (a lot is delivered once).
export function sameLot(list, lot, exceptId = '', date = '') {
  const k = noKey(lot);
  if (!k) return null;
  for (const c of live(list)) {
    if (c.id === exceptId || !inYear(c, date)) continue;
    if ((c.lots || []).some((l) => noKey(l.lot) === k)) return c;
  }
  return null;
}

// Checks a challan typed in the form. Returns { ok, challan, errors: {field: key}, warnings: [] }.
// Error and warning values are i18n keys.
export function checkChallan(form, list, exceptId = '') {
  const errors = {};
  const warnings = [];
  const no = cleanNo(form.no);
  const party = cleanName(form.party);
  const date = form.date;
  if (!no) errors.no = 'err.no';
  else if (sameNo(list, no, exceptId, date)) errors.no = 'err.noUsed';
  if (!isDate(date)) errors.date = 'err.date';
  if (!party) errors.party = 'err.party';

  const lots = [];
  const seen = new Set();
  (form.lots || []).forEach((l, i) => {
    const blank = !squash(l.lot) && !squash(l.pch) && !squash(l.meters);
    if (blank) return;
    const lot = cleanNo(l.lot);
    const pch = cleanNo(l.pch);
    const quality = cleanQuality(l.quality);
    const m = cleanMeters(l.meters);
    if (!lot) errors['lot' + i] = 'err.lot';
    else if (seen.has(noKey(lot))) errors['lot' + i] = 'err.lotTwice';
    else if (sameLot(list, lot, exceptId, date)) warnings.push({ key: 'warn.lotUsed', lot });
    if (!quality) errors['quality' + i] = 'err.quality';
    if (m == null) errors['meters' + i] = 'err.meters';
    else if (m > 20000) errors['meters' + i] = 'err.metersBig';
    seen.add(noKey(lot));
    lots.push({ lot, pch, quality, meters: m });
  });
  if (!lots.length) errors.lots = 'err.lots';

  const ok = Object.keys(errors).length === 0;
  return { ok, errors, warnings, challan: { no, date, party, lots } };
}

// Newest first: by date, then by challan no.
export function byNewest(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return String(b.no).localeCompare(String(a.no), 'en', { numeric: true });
}

// Oldest first, as in the challan book.
export function byBook(a, b) {
  return -byNewest(a, b);
}

export function search(list, text) {
  const q = squash(text).toLowerCase();
  if (!q) return list;
  return list.filter((c) => {
    if (String(c.no).toLowerCase().includes(q)) return true;
    if (String(c.party).toLowerCase().includes(q)) return true;
    if (c.bill && String(c.bill.no).toLowerCase().includes(q)) return true;
    return (c.lots || []).some(
      (l) => String(l.lot).toLowerCase().includes(q) || String(l.pch).toLowerCase().includes(q) || String(l.quality).toLowerCase().includes(q),
    );
  });
}

export function partiesIn(list) {
  const out = [];
  for (const c of live(list)) if (!out.some((n) => sameName(n, c.party))) out.push(c.party);
  return out;
}

// ---- challan table: many challans typed as rows, one row per lot ----
// A row: { no, date, party, lot, pch, quality, meters }. Rows with the same challan no.
// make one challan; they must share the date and the party.
// A row with no lot, party challan no. or meters is empty and left out (as in checkChallan).

export const blankRow = (r = {}) => ({ no: r.no || '', date: r.date || '', party: r.party || '', lot: '', pch: '', quality: r.quality || '', meters: '' });

export const rowIsEmpty = (r) => !squash(r.lot) && !squash(r.pch) && !squash(r.meters);

// Returns { groups: [{ rows: [index], challan, ok, warnings }], errors: { index: { field: key } } }.
// A group is ok when its challan passes checkChallan and no row in it has an error.
export function checkTable(rows, list) {
  const errors = {};
  const bad = (i, field, key) => {
    errors[i] = errors[i] || {};
    if (!errors[i][field]) errors[i][field] = key;
  };
  const byNo = new Map();
  (rows || []).forEach((r, i) => {
    if (rowIsEmpty(r)) return;
    const k = noKey(cleanNo(r.no));
    if (!k) return bad(i, 'no', 'err.no');
    if (!byNo.has(k)) byNo.set(k, []);
    byNo.get(k).push(i);
  });

  const lotsSeen = new Map(); // lot key -> challan no. key, across the whole table
  const groups = [];
  for (const [k, idx] of byNo) {
    const first = rows[idx[0]];
    for (const i of idx.slice(1)) {
      if (rows[i].date !== first.date) bad(i, 'date', 'err.tblDate');
      if (nameKey(rows[i].party) !== nameKey(first.party)) bad(i, 'party', 'err.tblParty');
    }
    const form = { no: first.no, date: first.date, party: first.party, lots: idx.map((i) => ({ lot: rows[i].lot, pch: rows[i].pch, quality: rows[i].quality, meters: rows[i].meters })) };
    const res = checkChallan(form, list);
    for (const [field, key] of Object.entries(res.errors)) {
      const m = /^(lot|quality|meters)(\d+)$/.exec(field);
      if (m) bad(idx[Number(m[2])], m[1], key);
      else if (field !== 'lots') bad(idx[0], field, key);
    }
    idx.forEach((i) => {
      const lk = noKey(cleanNo(rows[i].lot));
      if (!lk) return;
      if (lotsSeen.has(lk) && lotsSeen.get(lk) !== k) bad(i, 'lot', 'err.tblLotTwice');
      else lotsSeen.set(lk, k);
    });
    const ok = idx.every((i) => !errors[i]);
    groups.push({ rows: idx, challan: res.challan, ok, warnings: res.warnings });
  }
  return { groups, errors };
}
