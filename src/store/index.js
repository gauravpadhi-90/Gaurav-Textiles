// The app's data and every change to it. Screens read the signals and call the actions;
// they never write to the database themselves, so each change is checked and logged in one place.

import { signal, computed } from '@preact/signals';
import { firebaseConfig } from '../config.js';
import { createLocalStore } from './local.js';
import { checkChallan, live, byNewest, totalMeters } from '../lib/challans.js';
import { billsToMake, billsMade, DEFAULT_SETTINGS } from '../lib/bills.js';
import { cleanName, cleanGstin, gstinOk, findParty, sameName, withRate, nameKey, byName } from '../lib/parties.js';
import { cleanRate } from '../lib/money.js';
import { isDate, todayIST } from '../lib/dates.js';

export const db = signal({ ready: false, challans: [], parties: [], settings: null, log: [] });
export const user = signal(undefined); // undefined while checking, null when signed out
export const online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
export const loadError = signal('');

export const settings = computed(() => ({ ...DEFAULT_SETTINGS, qualities: [], ...(db.value.settings || {}) }));
export const challans = computed(() => live(db.value.challans).sort(byNewest));
export const parties = computed(() => [...db.value.parties].sort(byName));
export const toMake = computed(() => billsToMake(db.value.challans, db.value.parties, settings.value));
export const made = computed(() => billsMade(db.value.challans));
export const qualities = computed(() => {
  const out = [...(settings.value.qualities || [])];
  for (const c of challans.value) for (const l of c.lots || []) if (l.quality && !out.some((q) => nameKey(q) === nameKey(l.quality))) out.push(l.quality);
  return out;
});

let store = null;
let stopWatch = null;

export async function start() {
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => (online.value = true));
    window.addEventListener('offline', () => (online.value = false));
  }
  if (firebaseConfig) {
    const { createFirebaseStore } = await import('./firebase.js');
    store = createFirebaseStore(firebaseConfig);
  } else {
    store = createLocalStore();
  }
  store.onUser((u) => {
    user.value = u;
    if (stopWatch) stopWatch();
    stopWatch = null;
    if (u) stopWatch = store.watch((s) => (db.value = s), (e) => (loadError.value = e.message || String(e)));
    else db.value = { ready: false, challans: [], parties: [], settings: null, log: [] };
  });
}

export const isTrial = () => !firebaseConfig;
export const signIn = (email, password) => store.signIn(email.trim(), password);
export const signOut = () => store.signOut();

const who = () => (user.value && user.value.email) || '';

function logEntry(action, what) {
  return { col: 'log', id: store.newId(), data: { action, what: String(what).slice(0, 120), by: who(), at: '__now__' } };
}

// Firestore keeps offline writes and sends them later; don't hold the screen waiting for that.
function send(writes) {
  const p = store.write(writes);
  if (!online.value) return Promise.resolve();
  return Promise.race([p, new Promise((r) => setTimeout(r, 4000))]);
}

// ---- challans ----

export function nextChallanNo() {
  let best = 0;
  for (const c of db.value.challans) {
    const n = parseInt(String(c.no).replace(/\D/g, ''), 10);
    if (Number.isFinite(n) && n > best) best = n;
  }
  return best ? String(best + 1) : '';
}

export function blankChallan(last) {
  return {
    no: nextChallanNo(),
    date: (last && last.keepDate && last.date) || todayIST(),
    party: (last && last.party) || '',
    lots: [{ lot: '', pch: '', quality: (last && last.quality) || '', meters: '' }],
  };
}

// Returns the same { ok, errors, warnings } as checkChallan; saves only when ok.
// A warning (lot already on another challan) stops the save until that lot is in okLots.
export async function saveChallan(form, editing, okLots = []) {
  const res = checkChallan(form, db.value.challans, editing ? editing.id : '');
  if (!res.ok) return res;
  if (res.warnings.some((w) => !okLots.includes(w.lot))) return { ...res, ok: false, needsOk: true };
  const party = findParty(db.value.parties, res.challan.party);
  if (party) res.challan.party = party.name;
  const id = editing ? editing.id : store.newId();
  const data = { ...res.challan, by: who(), at: '__now__' };
  if (editing && editing.createdBy) data.createdBy = editing.createdBy;
  else if (!editing) data.createdBy = who();
  await send([
    { col: 'challans', id, data },
    logEntry(editing ? 'challan.edit' : 'challan.add', `${res.challan.no} · ${res.challan.party} · ${totalMeters(res.challan)} m`),
  ]);
  return { ...res, id };
}

export async function deleteChallan(c) {
  if (c.bill) throw new Error('billed');
  await send([
    { col: 'challans', id: c.id, data: { deleted: true, by: who(), at: '__now__' }, merge: true },
    logEntry('challan.delete', `${c.no} · ${c.party}`),
  ]);
}

// ---- bills ----

// Marks every challan of a bill with the Vyapar invoice no. (the PC script does the same).
export async function markBillMade(bill, no, date) {
  no = String(no || '').trim().slice(0, 30);
  if (!no) throw new Error('no');
  if (!isDate(date)) throw new Error('date');
  const id = 'B' + nameKey(no).replace(/[^a-z0-9]+/g, '-');
  const mark = { id, no, date, amount: bill.total, by: who() };
  await send([
    ...bill.challans.map((c) => ({ col: 'challans', id: c.id, data: { bill: mark }, merge: true })),
    logEntry('bill.made', `${no} · ${bill.party}`),
  ]);
}

export async function undoBill(b) {
  await send([
    ...b.challans.map((c) => ({ col: 'challans', id: c.id, data: { bill: null }, merge: true })),
    logEntry('bill.undo', `${b.no} · ${b.party}`),
  ]);
}

// ---- parties ----

// form: { name, gstin, address, newRate, newRateFrom, newRateQuality }
export async function saveParty(form, editing) {
  const errors = {};
  const name = cleanName(form.name);
  const gstin = cleanGstin(form.gstin);
  if (!name) errors.name = 'err.party';
  else if (db.value.parties.some((p) => sameName(p.name, name) && (!editing || p.id !== editing.id))) errors.name = 'pt.nameUsed';
  if (gstin && !gstinOk(gstin)) errors.gstin = 'pt.gstinBad';
  let rates = (editing && editing.rates) || [];
  let qualityRates = { ...((editing && editing.qualityRates) || {}) };
  const rateText = String(form.newRate || '').trim();
  if (rateText) {
    const rate = cleanRate(rateText);
    if (rate == null) errors.newRate = 'pt.rate';
    if (!isDate(form.newRateFrom)) errors.newRateFrom = 'err.date';
    if (!errors.newRate && !errors.newRateFrom) {
      const q = nameKey(form.newRateQuality || '');
      if (q) qualityRates[q] = withRate(qualityRates[q], form.newRateFrom, rate);
      else rates = withRate(rates, form.newRateFrom, rate);
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  const id = editing ? editing.id : store.newId();
  const data = { name, gstin, address: String(form.address || '').trim().slice(0, 200), rates, qualityRates, by: who(), at: '__now__' };
  const writes = [{ col: 'parties', id, data }, logEntry('party.save', name)];
  // A renamed party: keep its unbilled challans on the new name, so their bill finds the rate.
  if (editing && !sameName(editing.name, name)) {
    for (const c of live(db.value.challans)) {
      if (!c.bill && sameName(c.party, editing.name)) writes.push({ col: 'challans', id: c.id, data: { party: name }, merge: true });
    }
  }
  await send(writes);
  return { ok: true, id };
}

export async function removeRate(party, quality, from) {
  const data = {};
  if (quality) {
    const q = { ...(party.qualityRates || {}) };
    q[quality] = (q[quality] || []).filter((r) => r.from !== from);
    if (!q[quality].length) delete q[quality];
    data.qualityRates = q;
  } else data.rates = (party.rates || []).filter((r) => r.from !== from);
  const { id, ...rest } = party;
  await send([{ col: 'parties', id, data: { ...rest, ...data, by: who(), at: '__now__' } }, logEntry('party.save', party.name)]);
}

// ---- settings ----

export async function saveSettings(form) {
  const gst = Number(form.gst);
  const errors = {};
  if (!Number.isFinite(gst) || gst < 0 || gst > 28) errors.gst = 'more.gst';
  const hsn = String(form.hsn || '').replace(/\D/g, '').slice(0, 8);
  if (!hsn) errors.hsn = 'more.hsn';
  if (Object.keys(errors).length) return { ok: false, errors };
  const qualities = [];
  for (const q of form.qualities || []) {
    const c = String(q || '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 40);
    if (c && !qualities.includes(c)) qualities.push(c);
  }
  await send([{ col: 'settings', data: { gst, hsn, qualities } }, logEntry('settings.save', `GST ${gst}% · HSN ${hsn}`)]);
  return { ok: true };
}

export function backup() {
  const { challans: c, parties: p, settings: s } = db.value;
  return JSON.stringify({ app: 'gaurav-textile', at: new Date().toISOString(), challans: c, parties: p, settings: s }, null, 1);
}
