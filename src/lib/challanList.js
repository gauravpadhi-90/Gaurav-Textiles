// The challan list as a table, like the "Item Details" sheet of the Vyapar sale report:
// one row per lot with Date, Party, Item, P CH No., LOT No., CH No., Meters, Rate, Amount.
// The rate is the party's rate for that item on the challan date (the same one the bill uses);
// with none set, rate and amount are null and the row is left out of the amount total.

import { lineAmount } from './money.js';
import { findParty, rateOn } from './parties.js';

export function listRows(challans, parties) {
  const rows = [];
  for (const c of challans || []) {
    const party = findParty(parties, c.party);
    (c.lots || []).forEach((l, i) => {
      const m = Number(l.meters) || 0;
      const rate = rateOn(party, l.quality, c.date);
      rows.push({
        id: c.id,
        first: i === 0,
        date: c.date,
        party: c.party,
        item: l.quality || '',
        pch: l.pch || '',
        lot: l.lot || '',
        no: c.no,
        meters: m,
        rate,
        amount: rate == null ? null : lineAmount(m, rate),
        bill: c.bill || null,
      });
    });
  }
  return rows;
}

// Total meters (2 decimals) and amount in paise of the rows that have a rate.
export function listTotals(rows) {
  let meters = 0;
  let amount = 0;
  let noRate = 0;
  for (const r of rows) {
    meters += r.meters;
    if (r.amount == null) noRate++;
    else amount += r.amount;
  }
  return { meters: Math.round(meters * 100) / 100, amount, noRate };
}
