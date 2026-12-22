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
});

test('totals add all meters and the amounts that have a rate', () => {
  const tot = listTotals(listRows(challans, parties));
  assert.deepEqual(tot, { meters: 5750.5, amount: 904080, noRate: 1 });
  assert.deepEqual(listTotals([]), { meters: 0, amount: 0, noRate: 0 });
});
