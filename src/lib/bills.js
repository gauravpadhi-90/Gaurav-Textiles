// Bills to make in Vyapar, worked out from the challans that have no bill yet.
// One bill per party per challan date, like the paper process: every lot is one line
// (Item = quality, HSN/SAC, P CH No., LOT No., CH No., CH Date, F.Meter, Rate, Amount).
// HSN and GST come from the item master; a line whose item is not saved yet uses the app's
// defaults. Tax is worked out per GST rate: CGST + SGST half each inside Gujarat, IGST otherwise.
// The rate is the party's own rate for that item on the challan date; with none, the bill waits.
// The total is rounded to the rupee, as Vyapar does, and the difference shown as Round Off.

import { findParty, lotMoney, stateOf, HOME_STATE, nameKey } from './parties.js';
import { findItem } from './items.js';
import { live, byBook } from './challans.js';
import { fyOf } from './dates.js';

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

// Bill totals from its lines (paise). Each line may carry its own GST %; gstPct is the default.
export function totals(lines, gstPct, interState) {
  const byRate = new Map();
  for (const l of lines) {
    const g = Number(l.gst ?? gstPct);
    byRate.set(g, (byRate.get(g) || 0) + l.amount);
  }
  const parts = [...byRate.entries()].sort((a, b) => a[0] - b[0]).map(([gst, taxable]) => ({ gst, taxable, ...tax(taxable, gst, interState) }));
  const taxable = lines.reduce((s, l) => s + l.amount, 0);
  const sum = (k) => parts.reduce((s, p) => s + p[k], 0);
  const t = { cgst: sum('cgst'), sgst: sum('sgst'), igst: sum('igst'), total: sum('total') };
  const exact = taxable + t.total;
  const total = Math.round(exact / 100) * 100;
  return {
    taxable,
    ...t,
    gstParts: parts,
    roundOff: total - exact,
    total,
    meters: Math.round(lines.reduce((s, l) => s + l.meters, 0) * 100) / 100,
  };
}

// Lines for a set of challans of one party.
export function linesFor(challans, party, settings = DEFAULT_SETTINGS, items = []) {
  const lines = [];
  for (const c of [...challans].sort(byBook)) {
    for (const l of c.lots || []) {
      const { rate, amount } = lotMoney(party, l, c.date);
      const item = findItem(items, l.quality);
      lines.push({
        item: l.quality,
        hsn: (item && item.hsn) || settings.hsn,
        gst: Number(l.gst != null ? l.gst : item ? item.gst : settings.gst ?? DEFAULT_SETTINGS.gst),
        unit: (item && item.unit) || 'm',
        pch: l.pch || '',
        lot: l.lot,
        ch: c.no,
        chDate: c.date,
        meters: Number(l.meters),
        rate,
        amount: amount || 0,
        challanId: c.id,
      });
    }
  }
  return lines;
}

// Every bill still to make: [{ key, party, partyRec, date, challans, lines, missingRate, ...totals }]
// newest date first. A bill with a lot that has no rate yet is marked missingRate and can't be made;
// missing lists the items that need a rate for that party.
export function billsToMake(challans, parties, settings = DEFAULT_SETTINGS, items = []) {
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
    const lines = linesFor(g.challans, partyRec, settings, items);
    const interState = stateOf(partyRec && partyRec.gstin) !== HOME_STATE;
    const missing = [...new Set(lines.filter((l) => l.rate == null).map((l) => l.item))];
    const missingRate = missing.length > 0;
    const t = totals(lines, gst, interState);
    out.push({ ...g, partyRec, lines, missingRate, missing, interState, ...t, gst: t.gstParts.length === 1 ? t.gstParts[0].gst : gst });
  }
  return out.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.party.localeCompare(b.party)));
}

// A bill for challans picked by hand (Assign bill): lines, tax and total, or the items with no rate.
export function billFor(challans, partyRec, settings = DEFAULT_SETTINGS, items = []) {
  const gst = Number(settings.gst ?? DEFAULT_SETTINGS.gst);
  const lines = linesFor(challans, partyRec, settings, items);
  const interState = stateOf(partyRec && partyRec.gstin) !== HOME_STATE;
  const missing = [...new Set(lines.filter((l) => l.rate == null).map((l) => l.item))];
  return { lines, missing, missingRate: missing.length > 0, interState, ...totals(lines, gst, interState) };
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
    gstParts: bill.gstParts.map((p) => ({ gst: p.gst, taxable: p.taxable / 100, tax: p.total / 100 })),
    taxable: bill.taxable / 100,
    total: bill.total / 100,
  };
}

// Bills already made, from the challans' bill marks (the same no. in two financial years is two bills): [{ id, no, date, party, challans, meters }]
export function billsMade(challans) {
  const map = new Map();
  for (const c of live(challans)) {
    if (!c.bill) continue;
    const k = (c.bill.id || c.bill.no) + '|' + fyOf(c.bill.date);
    if (!map.has(k)) map.set(k, { id: c.bill.id, no: c.bill.no, date: c.bill.date, party: c.party, challans: [], meters: 0, amount: c.bill.amount });
    const b = map.get(k);
    b.challans.push(c);
    b.meters = Math.round((b.meters + (c.lots || []).reduce((s, l) => s + Number(l.meters || 0), 0)) * 100) / 100;
  }
  return [...map.values()].sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : String(b.no).localeCompare(String(a.no), 'en', { numeric: true })));
}
