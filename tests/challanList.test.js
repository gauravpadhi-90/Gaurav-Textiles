import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listRows, listTotals } from '../src/lib/challanList.js';

const parties = [{ id: 'p', name: 'Sun Siddhi', itemRates: { 'shantun viscose': [{ from: '2026-06-01', rate: 1.6 }] } }];
const challans = [
  { id: 'a', no: '263', date: '2026-06-25', party: 'Sun Siddhi', lots: [{ lot: '222', pch: '15', quality: 'SHANTUN VISCOSE', meters: 2813 }, { lot: '223', pch: '15', quality: 'OTHER', meters: 100 }] },
  { id: 'b', no: '264', date: '2026-06-25', party: 'sun siddhi', lots: [{ lot: '209', pch: '14', quality: 'SHANTUN VISCOSE', meters: 2837.5 }], bill: { no: '82' } },
];

test('one row per lot, with the party rate and amount', () => {
  const rows = listRows(challans, parties);
  assert.equal(rows.length, 3);
  assert.deepEqual(
    rows.map((r) => [r.date, r.party, r.item, r.pch, r.lot, r.no, r.meters, r.rate, r.amount, r.first]),
    [
      ['2026-06-25', 'Sun Siddhi', 'SHANTUN VISCOSE', '15', '222', '263', 2813, 1.6, 450080, true],
      ['2026-06-25', 'Sun Siddhi', 'OTHER', '15', '223', '263', 100, null, null, false],
      ['2026-06-25', 'sun siddhi', 'SHANTUN VISCOSE', '14', '209', '264', 2837.5, 1.6, 454000, true],
    ],
  );
  assert.equal(rows[2].bill.no, '82');
  assert.deepEqual(rows.map((r) => r.key), ['a~222', 'a~223', 'b~209']);
});

test('totals add all meters and the amounts that have a rate', () => {
  const tot = listTotals(listRows(challans, parties));
  assert.deepEqual(tot, { meters: 5750.5, amount: 904080, noRate: 1, gst: 0, challans: 2 });
  assert.deepEqual(listTotals([]), { meters: 0, amount: 0, noRate: 0, gst: 0, challans: 0 });
});

import { sortRows, moveCell } from '../src/lib/challanList.js';

const rowsOf = (list) => list.map((x, i) => ({ id: x.id || String(i), party: x.party || '', lot: x.lot || '', meters: x.meters || 0, amount: x.amount ?? null, bill: x.bill || null, date: x.date || '' }));

test('sorting by party, A to Z and back, ties keep their order', () => {
  const rows = rowsOf([{ id: 'a', party: 'Om' }, { id: 'b', party: 'laxmi' }, { id: 'c', party: 'Om' }, { id: 'd', party: '' }]);
  assert.deepEqual(sortRows(rows, 'party', 'asc').map((r) => r.id), ['b', 'a', 'c', 'd']);
  assert.deepEqual(sortRows(rows, 'party', 'desc').map((r) => r.id), ['a', 'c', 'b', 'd'], 'empty stays last');
  assert.deepEqual(sortRows(rows, null).map((r) => r.id), ['a', 'b', 'c', 'd'], 'no sort keeps the order');
});

test('lots sort in number order, meters and amounts as numbers, no rate last', () => {
  const rows = rowsOf([{ id: 'a', lot: '10', meters: 900, amount: 5 }, { id: 'b', lot: '9', meters: 1000, amount: null }, { id: 'c', lot: '100', meters: 80, amount: 7 }]);
  assert.deepEqual(sortRows(rows, 'lot').map((r) => r.lot), ['9', '10', '100']);
  assert.deepEqual(sortRows(rows, 'meters', 'desc').map((r) => r.meters), [1000, 900, 80]);
  assert.deepEqual(sortRows(rows, 'amount', 'desc').map((r) => r.id), ['c', 'a', 'b']);
});

test('first marks each new challan after sorting', () => {
  const rows = rowsOf([{ id: 'x', lot: '2' }, { id: 'x', lot: '1' }, { id: 'y', lot: '3' }]);
  assert.deepEqual(sortRows(rows, 'lot').map((r) => r.first), [true, false, true]);
});

test('arrow keys move the cell and stop at the edges', () => {
  assert.deepEqual(moveCell(null, 'ArrowDown', 3, 4), { r: 0, c: 0 });
  assert.deepEqual(moveCell({ r: 0, c: 0 }, 'ArrowDown', 3, 4), { r: 1, c: 0 });
  assert.deepEqual(moveCell({ r: 0, c: 0 }, 'ArrowUp', 3, 4), { r: 0, c: 0 });
  assert.deepEqual(moveCell({ r: 2, c: 3 }, 'ArrowRight', 3, 4), { r: 2, c: 3 });
  assert.deepEqual(moveCell({ r: 2, c: 3 }, 'ArrowLeft', 3, 4), { r: 2, c: 2 });
  assert.equal(moveCell({ r: 0, c: 0 }, 'Enter', 3, 4), null);
});

import { cleanOrder, LIST_COLS } from '../src/lib/challanList.js';
test('a saved column order is cleaned', () => {
  assert.deepEqual(cleanOrder(null), LIST_COLS);
  const o = cleanOrder(['party', 'date', 'bogus', 'party']);
  assert.deepEqual(o.slice(0, 2), ['party', 'date']);
  assert.equal(o.length, LIST_COLS.length);
});

test('his default column order, with a tick box before the party and after the meters', () => {
  assert.deepEqual(LIST_COLS, ['bill', 'billDate', 'check', 'party', 'no', 'date', 'lot', 'item', 'pch', 'meters', 'check2', 'rate', 'amount']);
  assert.deepEqual(sortRows(rowsOf([{ id: 'a' }, { id: 'b' }]), 'check2').map((r) => r.id), ['a', 'b']);
  const rows = rowsOf([{ id: 'a', bill: { no: '12' } }, { id: 'b' }, { id: 'c', bill: { no: '9' } }]);
  assert.deepEqual(sortRows(rows, 'bill').map((r) => r.id), ['c', 'a', 'b'], 'bill no. in number order, no bill last');
  assert.deepEqual(sortRows(rows, 'check').map((r) => r.id), ['a', 'b', 'c'], 'the tick column does not sort');
});

import { withMissing, missingKey } from '../src/lib/challanList.js';
test('a missing challan shows as a blank line at its place, out of the totals', () => {
  const ch = (id, no, date = '2026-12-10') => ({ id, no, date, meters: 100, amount: 160, missing: false });
  const rows = [ch('c', '318'), ch('c', '318'), ch('b', '315'), ch('a', '314'), ch('old', '316', '2025-12-10')];
  const k = missingKey('26-27', '316');
  const out = withMissing(rows, { [k]: { no: '316', fy: '26-27' }, gone: false });
  assert.deepEqual(out.map((r) => r.no), ['318', '318', '316', '315', '314', '316']);
  assert.ok(out[2].missing);
  assert.equal(listTotals(out).meters, 500);
  assert.equal(withMissing(rows, { [missingKey('26-27', '315')]: { no: '315', fy: '26-27' } }).length, rows.length, 'no line once the challan is there');
  assert.equal(withMissing(rows, { x: { no: '50', fy: '24-25' } }).length, rows.length, 'none of its year in the list');
  const top = withMissing(rows, { y: { no: '320', fy: '26-27' } });
  assert.equal(top[0].no, '320', 'above the highest when it is the newest');
});
test('bill date sorts like a date, no bill last', () => {
  const rows = [{ id: 'a', bill: { no: '1', date: '2026-12-05' } }, { id: 'b', bill: null }, { id: 'c', bill: { no: '2', date: '2026-11-30' } }];
  assert.deepEqual(sortRows(rows, 'billDate').map((r) => r.id), ['c', 'a', 'b']);
});

import { periodRange, inRange } from '../src/lib/challanList.js';
import { xlsx } from '../src/lib/xlsx.js';
test('date filter ranges, like Vyapar', () => {
  const today = '2026-12-23'; // a Wednesday
  assert.deepEqual(periodRange('today', today), { from: today, to: today });
  assert.deepEqual(periodRange('week', today), { from: '2026-12-21', to: today });
  assert.deepEqual(periodRange('month', today), { from: '2026-12-01', to: today });
  assert.deepEqual(periodRange('lastMonth', today), { from: '2026-11-01', to: '2026-11-30' });
  assert.deepEqual(periodRange('lastMonth', '2027-01-05'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(periodRange('year', today), { from: '2026-04-01', to: today });
  assert.deepEqual(periodRange('year', '2027-02-10'), { from: '2026-04-01', to: '2027-02-10' });
  assert.deepEqual(periodRange('custom', today, { from: '2026-10-01' }), { from: '2026-10-01', to: '' });
  assert.deepEqual(periodRange('all', today), { from: '', to: '' });
  assert.ok(inRange('2026-11-15', periodRange('lastMonth', today)));
  assert.ok(!inRange('2026-12-01', periodRange('lastMonth', today)));
});
test('GST and challan count in the totals', () => {
  const parties = [{ id: 'p', name: 'P', itemRates: { a: [{ from: '2026-01-01', rate: 1.6 }] } }];
  const rows = listRows([{ id: 'x', no: '1', date: '2026-12-01', party: 'P', lots: [{ lot: '1', quality: 'A', meters: 2813 }, { lot: '2', quality: 'A', meters: 2837.5 }] }], parties, () => 5);
  const tot = listTotals(rows);
  assert.equal(tot.amount, 904080);
  assert.equal(tot.gst, 22504 + 22700);
  assert.equal(tot.challans, 1);
});
test('the Excel file is a zip with the sheet', () => {
  const b = xlsx([['Party', 'Meters'], ['Om & Sons', 12.5]]);
  assert.equal(b[0], 0x50);
  assert.equal(b[1], 0x4b);
  const text = new TextDecoder().decode(b);
  assert.ok(text.includes('Om &amp; Sons'));
  assert.ok(text.includes('<v>12.5</v>'));
});
