// Sample data for the preview build only (VITE_SAMPLE=1), so the screens have something to show.
import { todayIST, addMonths, monthOf } from '../lib/dates.js';

export function sampleData() {
  const today = todayIST();
  const day = (n) => {
    const d = new Date(today + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  };
  const from = addMonths(monthOf(today), -6) + '-01';
  const parties = {
    p1: { name: 'Shree Ganesh Fabrics', gstin: '24AAACS1234K1Z5', address: 'Ring Road, Surat', rates: [{ from, rate: 1.6 }], qualityRates: {} },
    p2: { name: 'Laxmi Silk Mills', gstin: '24AAFCL5678M1Z2', address: 'Sachin GIDC, Surat', rates: [{ from, rate: 1.55 }], qualityRates: { 'georgette viscose': [{ from, rate: 1.75 }] } },
    p3: { name: 'Om Textiles', gstin: '27AAHFO9012P1Z8', address: 'Bhiwandi', rates: [{ from, rate: 1.7 }], qualityRates: {} },
  };
  const q = ['SHANTUN VISCOSE', 'GEORGETTE VISCOSE', 'RAYON SLUB'];
  const rows = [
    [0, 'Shree Ganesh Fabrics', [[q[0], 2813], [q[0], 2837.5]]],
    [0, 'Laxmi Silk Mills', [[q[1], 1960], [q[2], 2410]]],
    [1, 'Om Textiles', [[q[2], 3120]]],
    [2, 'New Party Sample', [[q[0], 1500]]],
    [3, 'Shree Ganesh Fabrics', [[q[0], 2750], [q[2], 2290.5]]],
    [5, 'Laxmi Silk Mills', [[q[1], 2205]]],
    [8, 'Om Textiles', [[q[0], 2980], [q[0], 3015]]],
  ];
  const challans = {};
  let no = 310;
  let lot = 4510;
  rows.reverse().forEach(([ago, party, lots], i) => {
    const id = 'c' + i;
    challans[id] = {
      no: String(no++),
      date: day(ago),
      party,
      lots: lots.map(([quality, meters]) => ({ lot: String(lot++), pch: String(700 + lot - 4500), quality, meters })),
      by: 'sample',
      at: Date.now() - ago * 864e5,
    };
    if (ago >= 5) challans[id].bill = { id: 'B' + id, no: 'Fy26-27/' + (80 + i), date: day(ago - 1), by: 'sample' };
  });
  return { challans, parties, settings: { gst: 5, hsn: '9988', qualities: q }, log: {} };
}
