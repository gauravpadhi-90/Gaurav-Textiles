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
  assert.deepEqual(tot, { meters: 5750.5, amount: 904080, noRate: 1 });
  assert.deepEqual(listTotals([]), { meters: 0, amount: 0, noRate: 0 });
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
  assert.deepEqual(LIST_COLS, ['bill', 'check', 'party', 'no', 'date', 'lot', 'item', 'pch', 'meters', 'check2', 'rate', 'amount']);
  assert.deepEqual(sortRows(rowsOf([{ id: 'a' }, { id: 'b' }]), 'check2').map((r) => r.id), ['a', 'b']);
  const rows = rowsOf([{ id: 'a', bill: { no: '12' } }, { id: 'b' }, { id: 'c', bill: { no: '9' } }]);
  assert.deepEqual(sortRows(rows, 'bill').map((r) => r.id), ['c', 'a', 'b'], 'bill no. in number order, no bill last');
  assert.deepEqual(sortRows(rows, 'check').map((r) => r.id), ['a', 'b', 'c'], 'the tick column does not sort');
});
