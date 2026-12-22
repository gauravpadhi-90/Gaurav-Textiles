// The app's data and every change to it. Screens read the signals and call the actions;
// they never write to the database themselves, so each change is checked and logged in one place.

import { signal, computed } from '@preact/signals';
import { firebaseConfig } from '../config.js';
import { createLocalStore } from './local.js';
import { checkChallan, checkTable, live, byNewest, totalMeters, nextNo, noKey } from '../lib/challans.js';
import { billsToMake, billsMade, DEFAULT_SETTINGS } from '../lib/bills.js';
import { cleanName, cleanGroup, cleanGstin, gstinOk, findParty, sameName, withRate, nameKey, byName, rateLists, groupsOf } from '../lib/parties.js';
import { checkItem, withAutoItems, findItem } from '../lib/items.js';
import { cleanRate } from '../lib/money.js';
import { isDate, todayIST, fyOf } from '../lib/dates.js';

export const db = signal({ ready: false, challans: [], parties: [], items: [], settings: null, review: {}, log: [] });
export const user = signal(undefined); // undefined while checking, null when signed out
export const online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
export const loadError = signal('');

export const settings = computed(() => ({ ...DEFAULT_SETTINGS, qualities: [], ...(db.value.settings || {}) }));
export const challans = computed(() => live(db.value.challans).sort(byNewest));
export const parties = computed(() => [...db.value.parties].sort(byName));
// Items: the saved item master, plus qualities seen in challans, old settings or old rates
// that are not saved as items yet (they show as "not saved" with the default HSN and GST).
export const items = computed(() => {
  const names = [...(settings.value.qualities || [])];
  for (const c of db.value.challans) for (const l of c.lots || []) if (l.quality) names.push(l.quality);
  for (const p of db.value.parties) for (const k of Object.keys(p.qualityRates || {})) names.push(k);
  return withAutoItems(db.value.items || [], names, settings.value);
});
export const qualities = computed(() => items.value.map((i) => i.name));
// The qualities to offer on a challan for a party: only the items that party has a rate for.
// A party with no rate yet (or a new party) gets the whole list, so a challan can still be typed.
export function qualitiesFor(partyName) {
  const p = findParty(db.value.parties, partyName);
  if (!p) return qualities.value;
  const keys = new Set(Object.entries(rateLists(p)).filter(([, l]) => l && l.length).map(([k]) => k));
  if (!keys.size) return qualities.value;
  const names = items.value.filter((i) => keys.has(nameKey(i.name))).map((i) => i.name);
  for (const k of keys) if (!names.some((n) => nameKey(n) === k)) names.push(k.toUpperCase());
  return names.sort((a, b) => a.localeCompare(b));
}
// Review marks on the challan list (ticked rows, cells marked red). Only marks: challans stay as they are.
export const review = computed(() => db.value.review || {});
export function setReviewMark(kind, key, on) {
  return store.write([{ col: 'review', data: { [kind]: { [key]: !!on } } }]);
}
// A missing challan line: { no, fy } to add, false to remove (see lib/challanList.js).
export function setMissing(key, value) {
  return store.write([{ col: 'review', data: { missing: { [key]: value || false } } }]);
}
export const groups = computed(() => groupsOf(db.value.parties));
export const toMake = computed(() => billsToMake(db.value.challans, db.value.parties, settings.value, items.value));
export const made = computed(() => billsMade(db.value.challans));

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
    else db.value = { ready: false, challans: [], parties: [], items: [], settings: null, review: {}, log: [] };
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

// This financial year's next no.; empty while the app has no challans at all.
export function nextChallanNo() {
  return db.value.challans.length ? nextNo(db.value.challans, todayIST()) : '';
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
  // A lot copied from Vyapar keeps its rate, amount and GST while its quality and meters stay the same.
  if (editing)
    res.challan.lots = res.challan.lots.map((l) => {
      const o = (editing.lots || []).find((x) => x.rate != null && nameKey(x.quality) === nameKey(l.quality) && Number(x.meters) === l.meters && noKey(x.lot) === noKey(l.lot));
      return o ? { ...o, ...l } : l;
    });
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

// Saves the good challans of the table in one go. Rows with a mistake stay, with errors.
// A lot already on an older challan is a warning: that challan waits until the lot is in okLots.
// Returns { saved: [row index], count, errors, warnings: [{ key, lot }] }.
export async function saveChallanTable(rows, okLots = []) {
  const { groups, errors } = checkTable(rows, db.value.challans);
  const saved = [];
  const warnings = [];
  const writes = [];
  let count = 0;
  for (const g of groups) {
    if (!g.ok) continue;
    const waiting = g.warnings.filter((w) => !okLots.includes(w.lot));
    if (waiting.length) {
      warnings.push(...waiting);
      continue;
    }
    const party = findParty(db.value.parties, g.challan.party);
    if (party) g.challan.party = party.name;
    writes.push({ col: 'challans', id: store.newId(), data: { ...g.challan, by: who(), at: '__now__', createdBy: who() } });
    writes.push(logEntry('challan.add', `${g.challan.no} · ${g.challan.party} · ${totalMeters(g.challan)} m`));
    saved.push(...g.rows);
    count++;
  }
  // Firestore takes up to 500 writes in one batch.
  for (let i = 0; i < writes.length; i += 400) await send(writes.slice(i, i + 400));
  return { saved, count, errors, warnings };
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

// Assign bill: he types the bill no. and date and ticks that party's challans.
// Returns { ok, errors } like the other saves.
export async function assignBill({ no, date, party, challanIds, amount }) {
  const errors = {};
  no = String(no || '').trim().slice(0, 30);
  if (!no) errors.no = 'bill.invoiceNo';
  else if (billsMade(db.value.challans).some((b) => nameKey(b.no) === nameKey(no) && fyOf(b.date) === fyOf(date))) errors.no = 'bill.noUsed';
  if (!isDate(date)) errors.date = 'err.date';
  if (!String(party || '').trim()) errors.party = 'err.party';
  const picked = live(db.value.challans).filter((c) => challanIds.includes(c.id));
  if (!picked.length) errors.challans = 'bill.pickChallans';
  else if (picked.some((c) => c.bill || nameKey(c.party) !== nameKey(party))) errors.challans = 'bill.wrongParty';
  if (Object.keys(errors).length) return { ok: false, errors };
  const id = 'B' + nameKey(no).replace(/[^a-z0-9]+/g, '-');
  const mark = { id, no, date, amount: amount == null ? null : amount, by: who() };
  await send([
    ...picked.map((c) => ({ col: 'challans', id: c.id, data: { bill: mark }, merge: true })),
    logEntry('bill.made', `${no} · ${party} · ${picked.length} ch`),
  ]);
  return { ok: true };
}

export async function undoBill(b) {
  await send([
    ...b.challans.map((c) => ({ col: 'challans', id: c.id, data: { bill: null }, merge: true })),
    logEntry('bill.undo', `${b.no} · ${b.party}`),
  ]);
}

// ---- parties ----

// form: { name, gstin, address, group, newRate, newRateFrom, newRateItem }
// A rate is always for one item. Each rate keeps when it was set and by whom (the rate history).
export async function saveParty(form, editing) {
  const errors = {};
  const name = cleanName(form.name);
  const gstin = cleanGstin(form.gstin);
  if (!name) errors.name = 'err.party';
  else if (db.value.parties.some((p) => sameName(p.name, name) && (!editing || p.id !== editing.id))) errors.name = 'pt.nameUsed';
  if (gstin && !gstinOk(gstin)) errors.gstin = 'pt.gstinBad';
  const itemRates = rateLists(editing);
  const rateText = String(form.newRate || '').trim();
  let rateNote = '';
  if (rateText) {
    const rate = cleanRate(rateText);
    if (rate == null) errors.newRate = 'pt.rate';
    if (!isDate(form.newRateFrom)) errors.newRateFrom = 'err.date';
    const k = nameKey(form.newRateItem || '');
    if (!k) errors.newRateItem = 'pt.pickItem';
    if (!errors.newRate && !errors.newRateFrom && !errors.newRateItem) {
      itemRates[k] = withRate(itemRates[k], form.newRateFrom, rate, { at: Date.now(), by: who() });
      rateNote = ` · ${String(form.newRateItem).toUpperCase()} ₹${rate} from ${form.newRateFrom}`;
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  const id = editing ? editing.id : store.newId();
  const data = {
    name,
    gstin,
    address: String(form.address || '').trim().slice(0, 200),
    group: cleanGroup(form.group),
    itemRates,
    by: who(),
    at: '__now__',
  };
  const writes = [{ col: 'parties', id, data }, logEntry(rateNote ? 'rate.set' : 'party.save', name + rateNote)];
  // A renamed party: keep its unbilled challans on the new name, so their bill finds the rate.
  if (editing && !sameName(editing.name, name)) {
    for (const c of live(db.value.challans)) {
      if (!c.bill && sameName(c.party, editing.name)) writes.push({ col: 'challans', id: c.id, data: { party: name }, merge: true });
    }
  }
  await send(writes);
  return { ok: true, id };
}

export async function removeRate(party, itemKey, from) {
  const itemRates = rateLists(party);
  itemRates[itemKey] = (itemRates[itemKey] || []).filter((r) => r.from !== from);
  if (!itemRates[itemKey].length) delete itemRates[itemKey];
  const { id, rates, qualityRates, ...rest } = party;
  await send([
    { col: 'parties', id, data: { ...rest, itemRates, by: who(), at: '__now__' } },
    logEntry('rate.remove', `${party.name} · ${itemKey.toUpperCase()} from ${from}`),
  ]);
}

// ---- items ----

// Returns { ok, errors, id }. A new item may come from an unsaved (auto) one.
export async function saveItem(form, editing) {
  const saved = editing && !editing.auto ? editing : null;
  const res = checkItem(form, items.value, saved ? saved.id : '');
  if (!res.ok) return res;
  const id = saved ? saved.id : store.newId();
  const writes = [{ col: 'items', id, data: { ...res.item, by: who(), at: '__now__' } }, logEntry('item.save', `${res.item.name} · HSN ${res.item.hsn} · GST ${res.item.gst}%`)];
  // A renamed item: move its unbilled challan lots and every party's rates to the new name.
  if (saved && nameKey(saved.name) !== nameKey(res.item.name)) {
    const oldK = nameKey(saved.name);
    const newK = nameKey(res.item.name);
    for (const c of live(db.value.challans)) {
      if (c.bill || !(c.lots || []).some((l) => nameKey(l.quality) === oldK)) continue;
      const lots = c.lots.map((l) => (nameKey(l.quality) === oldK ? { ...l, quality: res.item.name } : l));
      writes.push({ col: 'challans', id: c.id, data: { lots }, merge: true });
    }
    for (const p of db.value.parties) {
      const lists = rateLists(p);
      if (!lists[oldK]) continue;
      lists[newK] = [...(lists[newK] || []), ...lists[oldK]];
      delete lists[oldK];
      const { id: pid, rates, qualityRates, ...rest } = p;
      writes.push({ col: 'parties', id: pid, data: { ...rest, itemRates: lists } });
    }
  }
  await send(writes);
  return { ok: true, errors: {}, id };
}

export const itemByName = (name) => findItem(items.value, name);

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
  const { challans: c, parties: p, items: i, settings: s } = db.value;
  return JSON.stringify({ app: 'gaurav-textile', at: new Date().toISOString(), challans: c, parties: p, items: i, settings: s }, null, 1);
}
