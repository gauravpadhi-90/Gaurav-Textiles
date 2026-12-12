import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkChallan, nextNo, sameNo, search, totalMeters } from '../src/lib/challans.js';

const list = [
  { id: 'a', no: '263', date: '2026-06-25', party: 'Sun Siddhi', lots: [{ lot: '222', pch: '15', quality: 'SHANTUN VISCOSE', meters: 2813 }] },
  { id: 'b', no: '0264', date: '2026-06-25', party: 'Sun Siddhi', lots: [{ lot: '209', pch: '14', quality: 'SHANTUN VISCOSE', meters: 2837.5 }] },
  { id: 'z', no: '999', date: '2026-06-01', party: 'Gone', lots: [], deleted: true },
];

test('next challan no. follows the highest one in use', () => {
  assert.equal(nextNo(list), '265');
  assert.equal(nextNo([]), '1');
});

test('the same challan no. can not be used twice (0264 = 264)', () => {
  assert.ok(sameNo(list, '264'));
  assert.equal(sameNo(list, '264', 'b'), null);
  assert.equal(sameNo(list, '999'), null, 'a deleted challan frees its no.');
});

test('a good challan passes and is cleaned', () => {
  const r = checkChallan(
    { no: ' 265 ', date: '2026-06-26', party: '  sun   siddhi ', lots: [{ lot: '230', pch: '16', quality: 'shantun viscose', meters: '1,200.5' }, { lot: '', pch: '', meters: '' }] },
    list,
  );
  assert.equal(r.ok, true);
  assert.deepEqual(r.challan, { no: '265', date: '2026-06-26', party: 'sun siddhi', lots: [{ lot: '230', pch: '16', quality: 'SHANTUN VISCOSE', meters: 1200.5 }] });
});

test('mistakes are caught', () => {
  const r = checkChallan({ no: '263', date: 'x', party: '', lots: [{ lot: '1', quality: '', meters: 'abc' }, { lot: '1', quality: 'A', meters: 5 }] }, list);
  assert.equal(r.ok, false);
  assert.equal(r.errors.no, 'err.noUsed');
  assert.equal(r.errors.date, 'err.date');
  assert.equal(r.errors.party, 'err.party');
  assert.equal(r.errors.quality0, 'err.quality');
  assert.equal(r.errors.meters0, 'err.meters');
  assert.equal(r.errors.lot1, 'err.lotTwice');
});

test('a lot already delivered only warns', () => {
  const r = checkChallan({ no: '300', date: '2026-06-27', party: 'X', lots: [{ lot: '222', quality: 'A', meters: 5 }] }, list);
  assert.equal(r.ok, true);
  assert.equal(r.warnings[0].key, 'warn.lotUsed');
});

test('search and totals', () => {
  assert.equal(search(list, '209').length, 1);
  assert.equal(search(list, 'siddhi').length, 2);
  assert.equal(totalMeters(list[0]), 2813);
});
