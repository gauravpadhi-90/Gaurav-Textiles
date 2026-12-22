import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextNo, sameNo, checkChallan } from '../src/lib/challans.js';
import { billsMade, billFor } from '../src/lib/bills.js';
import { listRows } from '../src/lib/challanList.js';
import { fyOf } from '../src/lib/dates.js';

const lot = (x = {}) => ({ lot: '9', pch: '', quality: 'ORGANZA', meters: 100, ...x });
const ch = (id, no, date, bill, l) => ({ id, no, date, party: 'A', lots: [lot(l)], bill });

test('financial year runs April to March', () => {
  assert.equal(fyOf('2026-03-31'), '25-26');
  assert.equal(fyOf('2026-04-01'), '26-27');
  assert.equal(fyOf('2099-12-01'), '99-00');
});

test('next no. ignores nos. like 560,560A and counts one financial year', () => {
  const list = [ch('a', '833', '2026-12-21'), ch('b', '560,560A', '2026-10-01'), ch('c', '604-A', '2026-11-01'), ch('d', 'no CH', '2026-11-01'), ch('e', '900', '2026-03-01')];
  assert.equal(nextNo(list, '2026-12-22'), '834');
  assert.equal(nextNo(list, '2027-04-01'), '1');
});

test('a challan no. or lot used last year can be used again this year', () => {
  const list = [ch('a', '38', '2025-08-01')];
  assert.equal(sameNo(list, '38', '', '2026-08-01'), null);
  assert.ok(sameNo(list, '38', '', '2025-09-01'));
  const r = checkChallan({ no: '38', date: '2026-08-01', party: 'A', lots: [lot()] }, list);
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, []);
});

test('the same bill no. in two years is two bills', () => {
  assert.equal(billsMade([ch('a', '1', '2025-08-01', { id: 'B12', no: '12', date: '2025-08-02' }), ch('b', '1', '2026-08-01', { id: 'B12', no: '12', date: '2026-08-02' })]).length, 2);
});

test('a copied lot shows the rate and amount of its Vyapar bill, 0 too', () => {
  const parties = [{ name: 'A', gstin: '24AAAAA0000A1Z5', itemRates: { organza: [{ from: '2025-01-01', rate: 9 }] } }];
  const list = [ch('a', '1', '2026-08-01', null, { rate: 2.5, amount: 25001, gst: 12 }), ch('b', '2', '2026-08-01', null, { rate: 0, amount: 0 }), ch('c', '3', '2026-08-01')];
  assert.deepEqual(listRows(list, parties).map((r) => [r.rate, r.amount]), [[2.5, 25001], [0, 0], [9, 90000]]);
  const b = billFor(list, parties[0]);
  assert.equal(b.taxable, 115001);
  assert.equal(b.lines[0].gst, 12);
  assert.equal(b.missingRate, false);
});
