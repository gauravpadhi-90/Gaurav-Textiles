// Items (the item master): one per cloth quality, like Vyapar's Add Item screen.
// An item: { id, name, code, unit: 'm' | 'pcs', hsn, gst, kind: 'service' | 'goods' }
// Rates are not kept on the item: each party has its own rate for each item (see parties.js).

import { nameKey } from './parties.js';

export const UNITS = ['m', 'pcs'];
export const KINDS = ['service', 'goods'];
export const GST_RATES = [0, 5, 12, 18, 28];

const squash = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

export const cleanItemName = (s) => squash(s).toUpperCase().slice(0, 60);

// Checks an item form. Returns { ok, errors, item }.
export function checkItem(form, items, editingId = '') {
  const errors = {};
  const name = cleanItemName(form.name);
  if (!name) errors.name = 'it.needName';
  else if ((items || []).some((i) => !i.auto && i.id !== editingId && nameKey(i.name) === nameKey(name))) errors.name = 'it.nameUsed';
  const code = squash(form.code).toUpperCase().slice(0, 20);
  const unit = UNITS.includes(form.unit) ? form.unit : 'm';
  const kind = KINDS.includes(form.kind) ? form.kind : 'service';
  const hsn = String(form.hsn || '').replace(/\D/g, '').slice(0, 8);
  if (hsn.length < 4) errors.hsn = 'it.hsnBad';
  const gst = Number(form.gst);
  if (!GST_RATES.includes(gst)) errors.gst = 'it.gstBad';
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, errors: {}, item: { name, code, unit, kind, hsn, gst } };
}

// Saved items plus any quality used in challans or old rates that is not saved as an item yet.
// Those come in with the app's default HSN and GST (marked auto) until someone saves them.
export function withAutoItems(saved, names, settings) {
  const out = (saved || []).map((i) => ({ ...i }));
  const seen = new Set(out.map((i) => nameKey(i.name)));
  for (const n of names || []) {
    const name = cleanItemName(n);
    const k = nameKey(name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push({ id: 'auto:' + k, name, code: '', unit: 'm', kind: 'service', hsn: String(settings.hsn || '9988'), gst: Number(settings.gst ?? 5), auto: true });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function findItem(items, name) {
  const k = nameKey(name);
  return (items || []).find((i) => nameKey(i.name) === k) || null;
}

export const unitLabel = (unit) => (unit === 'pcs' ? 'pcs' : 'm');
