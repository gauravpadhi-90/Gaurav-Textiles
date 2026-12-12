// Bills to make in Vyapar, worked out from the challans that have no bill yet.
// One bill per party per challan date, like the paper process: every lot is one line
// (Item = quality, HSN/SAC, P CH No., LOT No., CH No., CH Date, F.Meter, Rate, Amount).
// Tax: GST on job work (default 5%), CGST + SGST half each inside Gujarat, IGST for other states.
// The total is rounded to the rupee, as Vyapar does, and the difference shown as Round Off.

import { lineAmount } from './money.js';
import { findParty, rateOn, stateOf, HOME_STATE, nameKey } from './parties.js';
import { live, byBook } from './challans.js';

export const DEFAULT_SETTINGS = { gst: 5, hsn: '9988' };

// Tax on a taxable amount (paise). Each half is rounded to the paisa, as on the sample bill.
export function tax(taxable, gstPct, interState) {
  if (interState) {
    const igst = Math.round((taxable * gstPct) / 100);
    return { cgst: 0, sgst: 0, igst, total: igst };
  }
  const half = Math.round((taxable * gstPct) / 200);
  return { cgst: half, sgst: half, igst: 0, total: half * 2 };
}

// Bill totals from its lines (paise).
export function totals(lines, gstPct, interState) {
  const taxable = lines.reduce((s, l) => s + l.amount, 0);
  const t = tax(taxable, gstPct, interState);
  const exact = taxable + t.total;
  const total = Math.round(exact / 100) * 100;
  return { taxable, ...t, roundOff: total - exact, total, meters: Math.round(lines.reduce((s, l) => s + l.meters, 0) * 100) / 100 };
}

// Lines for a set of challans of one party.
export function linesFor(challans, party, settings = DEFAULT_SETTINGS) {
  const lines = [];
  for (const c of [...challans].sort(byBook)) {
    for (const l of c.lots || []) {
      const rate = rateOn(party, l.quality, c.date);
      lines.push({
        item: l.quality,
        hsn: settings.hsn,
        pch: l.pch || '',
        lot: l.lot,
        ch: c.no,
        chDate: c.date,
        meters: Number(l.meters),
        rate,
        amount: rate == null ? 0 : lineAmount(Number(l.meters), rate),
        challanId: c.id,
      });
    }
  }
  return lines;
}

// Every bill still to make: [{ key, party, partyRec, date, challans, lines, missingRate, ...totals }]
// newest date first. A bill with a lot that has no rate yet is marked missingRate and can't be made.
export function billsToMake(challans, parties, settings = DEFAULT_SETTINGS) {
  const gst = Number(settings.gst ?? DEFAULT_SETTINGS.gst);
  const groups = new Map();
  for (const c of live(challans)) {
    if (c.bill) continue;
    const key = nameKey(c.party) + '|' + c.date;
    if (!groups.has(key)) groups.set(key, { key, party: c.party, date: c.date, challans: [] });
    groups.get(key).challans.push(c);
  }
  const out = [];
  for (const g of groups.values()) {
    const partyRec = findParty(parties, g.party);
    const lines = linesFor(g.challans, partyRec, settings);
    const interState = stateOf(partyRec && partyRec.gstin) !== HOME_STATE;
    const missingRate = lines.some((l) => l.rate == null);
    out.push({ ...g, partyRec, lines, missingRate, interState, gst, ...totals(lines, gst, interState) });
  }
  return out.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.party.localeCompare(b.party)));
}

// What the PC's Vyapar script reads: one record per bill ready to make (no missing rate).
export function forVyapar(bill) {
  return {
    key: bill.key,
    party: bill.party,
    gstin: (bill.partyRec && bill.partyRec.gstin) || '',
    date: bill.date,
    challanIds: bill.challans.map((c) => c.id),
    lines: bill.lines.map(({ challanId, ...l }) => ({ ...l, rate: l.rate, amount: l.amount / 100 })),
    gst: bill.gst,
    taxable: bill.taxable / 100,
    total: bill.total / 100,
  };
}

// Bills already made, from the challans' bill marks: [{ id, no, date, party, challans, meters }]
export function billsMade(challans) {
  const map = new Map();
  for (const c of live(challans)) {
    if (!c.bill) continue;
    const k = c.bill.id || c.bill.no;
    if (!map.has(k)) map.set(k, { id: c.bill.id, no: c.bill.no, date: c.bill.date, party: c.party, challans: [], meters: 0, amount: c.bill.amount });
    const b = map.get(k);
    b.challans.push(c);
    b.meters = Math.round((b.meters + (c.lots || []).reduce((s, l) => s + Number(l.meters || 0), 0)) * 100) / 100;
  }
  return [...map.values()].sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : String(b.no).localeCompare(String(a.no), 'en', { numeric: true })));
}
