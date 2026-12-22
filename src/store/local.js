// Trial store: keeps everything in this browser only. Same shape as the Firebase store, so the
// app can be tried before Firebase is set up (and in tests).

import { sampleData } from './sample.js';

const KEY = 'gaurav-textile-v1';

const copy = (v) => JSON.parse(JSON.stringify(v));

export function createLocalStore() {
  let data;
  try {
    data = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch (e) {
    data = {};
  }
  if (import.meta.env && import.meta.env.VITE_SAMPLE && !data.challans) data = sampleData();
  data.challans ||= {};
  data.parties ||= {};
  data.items ||= {};
  data.settings ||= null;
  data.review ||= {};
  data.log ||= {};
  const watchers = new Set();
  let n = 0;

  const state = () => ({
    ready: true,
    challans: Object.entries(data.challans).map(([id, v]) => ({ id, ...copy(v) })),
    parties: Object.entries(data.parties).map(([id, v]) => ({ id, ...copy(v) })),
    items: Object.entries(data.items).map(([id, v]) => ({ id, ...copy(v) })),
    settings: data.settings ? copy(data.settings) : null,
    review: copy(data.review),
    log: Object.entries(data.log)
      .map(([id, v]) => ({ id, ...copy(v) }))
      .sort((a, b) => b.at - a.at)
      .slice(0, 300),
  });

  function emit() {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) {
      /* full or blocked: keep working in memory */
    }
    const s = state();
    for (const cb of watchers) cb(s);
  }

  return {
    kind: 'local',
    newId: () => 'L' + Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 6),
    watch(cb) {
      watchers.add(cb);
      cb(state());
      return () => watchers.delete(cb);
    },
    // writes: [{ col: 'challans'|'parties'|'items'|'log', id, data, merge? }] or { col: 'settings', data }
    async write(writes) {
      for (const w of writes) {
        const stamped = { ...w.data };
        for (const k of Object.keys(stamped)) if (stamped[k] === '__now__') stamped[k] = Date.now();
        if (w.col === 'settings') data.settings = { ...(data.settings || {}), ...stamped };
        else if (w.col === 'review') for (const [k, v] of Object.entries(stamped)) data.review[k] = { ...(data.review[k] || {}), ...v };
        else data[w.col][w.id] = w.merge ? { ...(data[w.col][w.id] || {}), ...stamped } : stamped;
      }
      emit();
    },
    onUser(cb) {
      cb({ email: 'trial' });
      return () => {};
    },
    async signIn() {},
    async signOut() {},
  };
}
