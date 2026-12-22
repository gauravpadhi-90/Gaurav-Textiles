// The challan list as a table, like the "Item Details" sheet of the Vyapar sale report:
// one row per lot with Date, Party, Item, P CH No., LOT No., CH No., Meters, Rate, Amount.
// The rate is the party's rate for that item on the challan date (the same one the bill uses);
// with none set, rate and amount are null and the row is left out of the amount total.

import { findParty, lotMoney } from './parties.js';
import { noKey } from './challans.js';
import { fyOf } from './dates.js';

// gstOf(lot): the GST % of a lot (its own, its item's, or the app's default); without it GST is 0.
export function listRows(challans, parties, gstOf = null) {
  const rows = [];
  for (const c of challans || []) {
    const party = findParty(parties, c.party);
    (c.lots || []).forEach((l, i) => {
      const m = Number(l.meters) || 0;
      const { rate, amount } = lotMoney(party, l, c.date);
      const pct = gstOf ? Number(gstOf(l)) || 0 : 0;
      rows.push({
        id: c.id,
        // Names this lot for review marks (tick, red cells): challan id + lot no. (or its place).
        key: c.id + '~' + (String(l.lot || '').trim() || '#' + i),
        first: i === 0,
        date: c.date,
        party: c.party,
        item: l.quality || '',
        pch: l.pch || '',
        lot: l.lot || '',
        no: c.no,
        meters: m,
        rate,
        amount,
        gst: amount == null ? null : Math.round((amount * pct) / 100),
        bill: c.bill || null,
      });
    });
  }
  return rows;
}

// Total meters (2 decimals) and amount in paise of the rows that have a rate.
export function listTotals(rows) {
  let meters = 0;
  let amount = 0;
  let noRate = 0;
  let gst = 0;
  const ids = new Set();
  for (const r of rows) {
    if (r.missing) continue;
    ids.add(r.id);
    meters += r.meters;
    if (r.amount == null) noRate++;
    else amount += r.amount;
    if (r.gst != null) gst += r.gst;
  }
  return { meters: Math.round(meters * 100) / 100, amount, noRate, gst, challans: ids.size };
}

// Columns of the list in his default order (22 Dec 2026): bill no., bill date, tick, party, challan no., date, lot no.,
// quality, party challan no., finish meters, tick, rate, amount. The two tick boxes are one and the same
// tick ('check' and 'check2'); they sort by nothing.
export const LIST_COLS = ['bill', 'billDate', 'check', 'party', 'no', 'date', 'lot', 'item', 'pch', 'meters', 'check2', 'rate', 'amount'];
export const isCheckCol = (k) => k === 'check' || k === 'check2';
const NUMERIC = new Set(['meters', 'rate', 'amount']);
const sortValue = (r, key) => (key === 'bill' ? (r.bill ? String(r.bill.no) : '') : key === 'billDate' ? (r.bill && r.bill.date) || '' : r[key]);

// Rows sorted by one column, 'asc' or 'desc'. Text sorts A to Z with numbers in number order
// (lot 9 before lot 10); empty cells and missing rates go last either way. Ties keep their order.
// After sorting, `first` marks the first row of each run of the same challan.
export function sortRows(rows, key, dir = 'asc') {
  let out = rows;
  if (key && !isCheckCol(key) && LIST_COLS.includes(key)) {
    const sign = dir === 'desc' ? -1 : 1;
    out = rows
      .map((r, i) => ({ r, i }))
      .sort((a, b) => {
        const x = sortValue(a.r, key);
        const y = sortValue(b.r, key);
        const xe = x == null || x === '';
        const ye = y == null || y === '';
        if (xe || ye) return xe && ye ? a.i - b.i : xe ? 1 : -1;
        const c = NUMERIC.has(key) ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true, sensitivity: 'base' });
        return c ? c * sign : a.i - b.i;
      })
      .map((p) => p.r);
  }
  return out.map((r, i) => ({ ...r, first: i === 0 || out[i - 1].id !== r.id }));
}

// The cell a key press moves to in a table of `rows` x `cols`; null for other keys.
export function moveCell(cell, key, rows, cols) {
  if (!rows || !cols) return null;
  const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[key];
  if (!d) return null;
  if (!cell) return { r: 0, c: 0 };
  const clamp = (v, n) => Math.max(0, Math.min(n - 1, v));
  return { r: clamp(cell.r + d[0], rows), c: clamp(cell.c + d[1], cols) };
}

// The columns he can move, in his saved order: only known columns, each once, missing ones added at the end.
export function cleanOrder(o) {
  const out = Array.isArray(o) ? o.filter((k, i) => LIST_COLS.includes(k) && o.indexOf(k) === i) : [];
  for (const k of LIST_COLS) if (!out.includes(k)) out.push(k);
  return out;
}

// ---- missing challans: a blank red line he adds where a challan no. is missing from the book ----
// Kept in settings/review as missing: { key: { no, fy } } (false once removed). Never a challan,
// never in totals or bills.
export const missingKey = (fy, no) => fy + '|' + noKey(no);

const plainNo = (no) => (/^\d+$/.test(String(no || '').trim()) ? Number(no) : null);

// The rows with a blank line for each missing challan, placed by its no. among the challans of its
// financial year that are in the list (the list is newest first, so above the nearest lower no.).
// A missing no. with no challan of its year in the list is not shown.
export function withMissing(rows, missing) {
  const out = [...rows];
  const items = Object.entries(missing || {})
    .filter(([, v]) => v && v.no)
    .map(([key, v]) => ({ key, no: String(v.no), fy: v.fy, n: plainNo(v.no) }))
    .filter((m) => m.n != null)
    .sort((a, b) => b.n - a.n);
  for (const m of items) {
    const same = (r) => !r.missing && fyOf(r.date) === m.fy && plainNo(r.no) != null;
    if (out.some((r) => same(r) && plainNo(r.no) === m.n)) continue; // the challan is there now
    let lower = -1;
    let higher = -1;
    out.forEach((r, i) => {
      if (!same(r)) return;
      const n = plainNo(r.no);
      if (n < m.n && (lower < 0 || n > plainNo(out[lower].no))) lower = i;
      if (n > m.n && (higher < 0 || n < plainNo(out[higher].no))) higher = i;
    });
    if (lower < 0 && higher < 0) continue;
    let at;
    if (lower >= 0) {
      at = lower;
      while (at > 0 && out[at - 1].id === out[lower].id) at--; // first row of that challan
    } else {
      at = higher;
      while (at + 1 < out.length && out[at + 1].id === out[higher].id) at++;
      at++;
    }
    out.splice(at, 0, { id: 'missing:' + m.key, missing: true, mkey: m.key, key: 'missing~' + m.key, fy: m.fy, no: m.no, date: '', party: '', item: '', pch: '', lot: '', meters: 0, rate: null, amount: null, bill: null });
  }
  return out;
}

// ---- date filter, like Vyapar's sale list: on the challan date ----
export const PERIODS = ['all', 'today', 'week', 'month', 'lastMonth', 'year', 'custom'];

const iso = (d) => d.toISOString().slice(0, 10);
const day = (s) => new Date(s + 'T00:00:00Z');

// { from, to } (inclusive 'YYYY-MM-DD', '' = open) for a period, today being 'YYYY-MM-DD' in India.
// The week starts on Monday; the year is the financial year (from 1 April).
export function periodRange(kind, today, custom = {}) {
  const d = day(today);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  switch (kind) {
    case 'today':
      return { from: today, to: today };
    case 'week': {
      const back = (d.getUTCDay() + 6) % 7;
      return { from: iso(new Date(Date.UTC(y, m, d.getUTCDate() - back))), to: today };
    }
    case 'month':
      return { from: iso(new Date(Date.UTC(y, m, 1))), to: today };
    case 'lastMonth':
      return { from: iso(new Date(Date.UTC(y, m - 1, 1))), to: iso(new Date(Date.UTC(y, m, 0))) };
    case 'year':
      return { from: iso(new Date(Date.UTC(m >= 3 ? y : y - 1, 3, 1))), to: today };
    case 'custom':
      return { from: custom.from || '', to: custom.to || '' };
    default:
      return { from: '', to: '' };
  }
}

export const inRange = (date, { from, to }) => (!from || date >= from) && (!to || date <= to);
