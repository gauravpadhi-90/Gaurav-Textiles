import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkTable, blankRow, rowIsEmpty } from '../src/lib/challans.js';

const list = [{ id: 'a', no: '263', date: '2026-06-25', party: 'Sun Siddhi', lots: [{ lot: '222', pch: '15', quality: 'SHANTUN VISCOSE', meters: 2813 }] }];
const row = (no, lot, extra = {}) => ({ no, date: '2026-12-20', party: 'Sun Siddhi', lot, pch: '1', quality: 'shantun viscose', meters: '1000', ...extra });

test('rows with the same challan no. make one challan', () => {
  const r = checkTable([row('300', '501'), row('300', '502'), row('301', '503', { party: 'Om Fab' })], list);
  assert.deepEqual(r.errors, {});
  assert.equal(r.groups.length, 2);
  assert.deepEqual(r.groups[0].rows, [0, 1]);
  assert.equal(r.groups[0].challan.lots.length, 2);
  assert.equal(r.groups[1].challan.party, 'Om Fab');
  assert.ok(r.groups.every((g) => g.ok));
});

test('empty rows are left out', () => {
  const r = checkTable([row('300', '501'), blankRow({ no: '301', party: 'X', quality: 'Y' })], list);
  assert.equal(r.groups.length, 1);
  assert.ok(rowIsEmpty(blankRow()));
});

test('a mistake marks only that row and its challan', () => {
  const r = checkTable([row('300', '501', { meters: '' }), row('301', '502')], list);
  assert.equal(r.errors[0].meters, 'err.meters');
  assert.equal(r.groups.find((g) => g.rows.includes(0)).ok, false);
  assert.equal(r.groups.find((g) => g.rows.includes(1)).ok, true);
});

test('same challan no. needs the same date and party', () => {
  const r = checkTable([row('300', '501'), row('300', '502', { party: 'Om Fab' }), row('300', '503', { date: '2026-12-19' })], list);
  assert.equal(r.errors[1].party, 'err.tblParty');
  assert.equal(r.errors[2].date, 'err.tblDate');
  assert.equal(r.groups[0].ok, false);
});

test('a used challan no., a missing no. and a lot on two challans are caught', () => {
  const r = checkTable([row('263', '501'), row('', '502'), row('302', '600'), row('303', '600')], list);
  assert.equal(r.errors[0].no, 'err.noUsed');
  assert.equal(r.errors[1].no, 'err.no');
  assert.equal(r.errors[3].lot, 'err.tblLotTwice');
  assert.equal(r.errors[2], undefined);
});

test('a lot already on a saved challan is a warning, not an error', () => {
  const r = checkTable([row('300', '222')], list);
  assert.deepEqual(r.errors, {});
  assert.equal(r.groups[0].ok, true);
  assert.equal(r.groups[0].warnings[0].lot, '222');
});
