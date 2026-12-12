import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billsToMake, totals, tax, billsMade, forVyapar } from '../src/lib/bills.js';
import { rateOn, withRate, gstinOk, stateOf } from '../src/lib/parties.js';
import { inr, cleanMeters, lineAmount } from '../src/lib/money.js';

const party = {
  id: 'p1',
  name: 'SUN SIDDHI CREATION',
  gstin: '24ABKPC8425E1ZY',
  rates: [{ from: '2026-04-01', rate: 1.6 }],
};

// The two challans behind the sample bill (Fy26-27/82, 25/06/2026).
const challans = [
  { id: 'a', no: '263', date: '2026-06-25', party: 'Sun Siddhi Creation', lots: [{ lot: '222', pch: '15', quality: 'SHANTUN VISCOSE', meters: 2813 }] },
  { id: 'b', no: '264', date: '2026-06-25', party: 'SUN SIDDHI CREATION', lots: [{ lot: '209', pch: '14', quality: 'SHANTUN VISCOSE', meters: 2837.5 }] },
];

test('the sample bill comes out exactly as Vyapar printed it', () => {
  const [bill, ...rest] = billsToMake(challans, [party]);
  assert.equal(rest.length, 0, 'one bill for one party on one day');
  assert.equal(bill.lines.length, 2);
  assert.deepEqual(
    bill.lines.map((l) => [l.pch, l.lot, l.ch, l.meters, l.rate, l.amount]),
    [
      ['15', '222', '263', 2813, 1.6, 450080],
      ['14', '209', '264', 2837.5, 1.6, 454000],
    ],
  );
  assert.equal(bill.meters, 5650.5);
  assert.equal(bill.taxable, 904080);
  assert.equal(bill.cgst, 22602);
  assert.equal(bill.sgst, 22602);
  assert.equal(bill.total, 949300);
  assert.equal(bill.roundOff, 16);
  assert.equal(bill.missingRate, false);
  assert.equal(bill.interState, false);
});

test('different days or parties make different bills', () => {
  const more = [
    ...challans,
    { id: 'c', no: '265', date: '2026-06-26', party: 'Sun Siddhi Creation', lots: [{ lot: '230', pch: '16', quality: 'SHANTUN VISCOSE', meters: 100 }] },
    { id: 'd', no: '266', date: '2026-06-26', party: 'Other Party', lots: [{ lot: '231', pch: '1', quality: 'CREPE', meters: 50 }] },
  ];
  const bills = billsToMake(more, [party]);
  assert.equal(bills.length, 3);
  assert.equal(bills[0].date, '2026-06-26');
  const other = bills.find((b) => b.party === 'Other Party');
  assert.equal(other.missingRate, true, 'no rate for a party not in the list');
});

test('billed and deleted challans are left out', () => {
  const list = [{ ...challans[0], bill: { id: 'x', no: 'Fy26-27/82', date: '2026-06-25' } }, { ...challans[1], deleted: true }];
  assert.equal(billsToMake(list, [party]).length, 0);
  const made = billsMade(list);
  assert.equal(made.length, 1);
  assert.equal(made[0].meters, 2813);
});

test('rates go by date, and a quality rate beats the party rate', () => {
  const p = { ...party, rates: withRate(party.rates, '2026-07-01', 1.75), qualityRates: { crepe: [{ from: '2026-01-01', rate: 2 }] } };
  assert.equal(rateOn(p, 'SHANTUN VISCOSE', '2026-06-30'), 1.6);
  assert.equal(rateOn(p, 'SHANTUN VISCOSE', '2026-07-01'), 1.75);
  assert.equal(rateOn(p, 'CREPE', '2026-06-30'), 2);
  assert.equal(rateOn(p, 'SHANTUN VISCOSE', '2026-03-01'), null);
});

test('a party outside Gujarat pays IGST', () => {
  assert.equal(stateOf('27ABCDE1234F1Z5'), '27');
  assert.deepEqual(tax(100000, 5, true), { cgst: 0, sgst: 0, igst: 5000, total: 5000 });
  const t = totals([{ amount: 100000, meters: 10 }], 5, false);
  assert.equal(t.cgst + t.sgst, 5000);
});

test('GSTIN check', () => {
  assert.ok(gstinOk('24AAXPP9832C1Z9'));
  assert.ok(!gstinOk('24AAXPP9832C1Y9'));
  assert.ok(!gstinOk('hello'));
});

test('money helpers', () => {
  assert.equal(inr(949300), '₹ 9,493.00');
  assert.equal(inr(12345678), '₹ 1,23,456.78');
  assert.equal(cleanMeters('2,837.50'), 2837.5);
  assert.equal(cleanMeters('-3'), null);
  assert.equal(lineAmount(2837.5, 1.6), 454000);
});

test('what the PC reads', () => {
  const [bill] = billsToMake(challans, [party]);
  const v = forVyapar(bill);
  assert.equal(v.total, 9493);
  assert.equal(v.lines[0].amount, 4500.8);
  assert.deepEqual(v.challanIds.sort(), ['a', 'b']);
});
