import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billsToMake, totals, tax, billsMade, forVyapar } from '../src/lib/bills.js';
import { rateOn, rateRecord, withRate, gstinOk, stateOf, groupsOf } from '../src/lib/parties.js';
import { checkItem, withAutoItems } from '../src/lib/items.js';
import { inr, cleanMeters, lineAmount } from '../src/lib/money.js';

const party = {
  id: 'p1',
  name: 'SUN SIDDHI CREATION',
  gstin: '24ABKPC8425E1ZY',
  itemRates: { 'shantun viscose': [{ from: '2026-04-01', rate: 1.6 }] },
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

test('rates go by date, per party per item, with no rate for all items', () => {
  const p = {
    ...party,
    rates: [{ from: '2026-01-01', rate: 9 }], // old party-wide rate: no longer used
    itemRates: { 'shantun viscose': withRate(party.itemRates['shantun viscose'], '2026-07-01', 1.75, { at: 1, by: 'x' }) },
    qualityRates: { crepe: [{ from: '2026-01-01', rate: 2 }] }, // old record shape still read
  };
  assert.equal(rateOn(p, 'SHANTUN VISCOSE', '2026-06-30'), 1.6);
  assert.equal(rateOn(p, 'SHANTUN VISCOSE', '2026-07-01'), 1.75);
  assert.equal(rateRecord(p, 'shantun viscose', '2026-07-02').by, 'x');
  assert.equal(rateOn(p, 'CREPE', '2026-06-30'), 2);
  assert.equal(rateOn(p, 'RAYON SLUB', '2026-06-30'), null, 'no item rate means no rate');
  assert.equal(rateOn(p, 'SHANTUN VISCOSE', '2026-03-01'), null);
});

test('a bill waits and names each item that has no rate for that party', () => {
  const list = [{ id: 'e', no: '270', date: '2026-06-27', party: 'Sun Siddhi Creation', lots: [{ lot: '1', quality: 'SHANTUN VISCOSE', meters: 10 }, { lot: '2', quality: 'RAYON SLUB', meters: 5 }] }];
  const [b] = billsToMake(list, [party]);
  assert.equal(b.missingRate, true);
  assert.deepEqual(b.missing, ['RAYON SLUB']);
});

test('HSN and GST come from the item, and tax is worked out per GST rate', () => {
  const p = { ...party, itemRates: { ...party.itemRates, 'printed saree': [{ from: '2026-01-01', rate: 100 }] } };
  const items = withAutoItems([{ id: 'i1', name: 'PRINTED SAREE', unit: 'pcs', kind: 'goods', hsn: '5407', gst: 12 }], ['SHANTUN VISCOSE'], { gst: 5, hsn: '9988' });
  const list = [{ id: 'f', no: '271', date: '2026-06-28', party: 'Sun Siddhi Creation', lots: [{ lot: '1', quality: 'SHANTUN VISCOSE', meters: 1000 }, { lot: '2', quality: 'Printed Saree', meters: 10 }] }];
  const [b] = billsToMake(list, [p], { gst: 5, hsn: '9988' }, items);
  assert.equal(b.lines[0].hsn, '9988');
  assert.equal(b.lines[1].hsn, '5407');
  assert.equal(b.lines[1].unit, 'pcs');
  assert.deepEqual(b.gstParts.map((x) => [x.gst, x.taxable, x.cgst]), [[5, 160000, 4000], [12, 100000, 6000]]);
  assert.equal(b.total, Math.round((160000 + 8000 + 100000 + 12000) / 100) * 100);
  assert.equal(b.gst, 5, 'mixed rates: bill shows the default, parts carry each rate');
});

test('items: checks, unsaved qualities come in with defaults, groups list', () => {
  assert.equal(checkItem({ name: '', hsn: '9988', gst: '5' }, []).errors.name, 'it.needName');
  assert.equal(checkItem({ name: 'x', hsn: '12', gst: '5' }, []).errors.hsn, 'it.hsnBad');
  assert.equal(checkItem({ name: 'x', hsn: '9988', gst: '7' }, []).errors.gst, 'it.gstBad');
  assert.equal(checkItem({ name: 'crepe', hsn: '9988', gst: '5' }, [{ id: 'a', name: 'CREPE' }]).errors.name, 'it.nameUsed');
  assert.deepEqual(checkItem({ name: ' crepe ', hsn: '9988', gst: '5', unit: 'pcs' }, []).item, { name: 'CREPE', code: '', unit: 'pcs', kind: 'service', hsn: '9988', gst: 5 });
  const all = withAutoItems([{ id: 'a', name: 'CREPE', hsn: '5407', gst: 12 }], ['crepe', 'Rayon  slub'], { gst: 5, hsn: '9988' });
  assert.deepEqual(all.map((i) => [i.name, !!i.auto, i.gst]), [['CREPE', false, 12], ['RAYON SLUB', true, 5]]);
  assert.deepEqual(groupsOf([{ group: 'Ganesh' }, { group: 'ganesh' }, {}, { group: 'Alpha' }]), ['Alpha', 'Ganesh']);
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
