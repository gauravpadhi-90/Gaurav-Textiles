// The challan list as a table, like the "Item Details" sheet of the Vyapar sale report:
// one row per lot with Date, Party, Item, P CH No., LOT No., CH No., Meters, Rate, Amount.
// The rate is the party's rate for that item on the challan date (the same one the bill uses);
// with none set, rate and amount are null and the row is left out of the amount total.

import { lineAmount } from './money.js';
import { findParty, rateOn } from './parties.js';

export function listRows(challans, parties) {
  const rows = [];
  for (const c of challans || []) {
    const party = findParty(parties, c.party);
    (c.lots || []).forEach((l, i) => {
      const m = Number(l.meters) || 0;
      const rate = rateOn(party, l.quality, c.date);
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
        amount: rate == null ? null : lineAmount(m, rate),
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
  for (const r of rows) {
    meters += r.meters;
    if (r.amount == null) noRate++;
    else amount += r.amount;
  }
  return { meters: Math.round(meters * 100) / 100, amount, noRate };
}

// Columns of the list in his default order (22 Dec 2026): bill no., tick, party, challan no., date, lot no.,
// quality, party challan no., finish meters, tick, rate, amount. The two tick boxes are one and the same
// tick ('check' and 'check2'); they sort by nothing.
export const LIST_COLS = ['bill', 'check', 'party', 'no', 'date', 'lot', 'item', 'pch', 'meters', 'check2', 'rate', 'amount'];
export const isCheckCol = (k) => k === 'check' || k === 'check2';
const NUMERIC = new Set(['meters', 'rate', 'amount']);
const sortValue = (r, key) => (key === 'bill' ? (r.bill ? String(r.bill.no) : '') : r[key]);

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
