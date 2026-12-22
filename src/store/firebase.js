// Store on Google Firebase: Firestore for the data, email + password sign-in.
// Works offline: changes show at once and reach Firebase when the phone is online again.
//
//   challans/{id}   a delivery challan (see src/lib/challans.js)
//   parties/{id}    a party, its group and its rate per item (see src/lib/parties.js)
//   items/{id}      the item master: name, code, unit, HSN, GST (see src/lib/items.js)
//   settings/main   { gst, hsn, qualities: [] }
//   settings/review review marks on the challan list: { checks: { rowKey: true }, red: { cellKey: true } }
//   log/{id}        change history: { action, what, by, at }

import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  collection,
  doc,
  onSnapshot,
  query,
  orderBy,
  limit,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';

const plain = (d) => {
  const out = { id: d.id };
  for (const [k, v] of Object.entries(d.data())) out[k] = v && typeof v.toMillis === 'function' ? v.toMillis() : v;
  return out;
};

export function createFirebaseStore(config) {
  const app = initializeApp(config);
  // iPhone browsers can hold Firebase replies for long; long polling avoids that.
  const apple = typeof navigator !== 'undefined' && /Apple/.test(navigator.vendor || '');
  const net = { ignoreUndefinedProperties: true, ...(apple ? { experimentalForceLongPolling: true } : {}) };
  let db;
  try {
    db = initializeFirestore(app, { ...net, localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch (e) {
    db = initializeFirestore(app, { ...net, localCache: memoryLocalCache() });
  }
  const auth = getAuth(app);
  return {
    kind: 'firebase',
    newId: () => doc(collection(db, 'challans')).id,
    watch(cb, onError) {
      const s = { ready: false, challans: [], parties: [], items: [], settings: null, review: {}, log: [] };
      const got = new Set();
      const send = (part) => {
        got.add(part);
        s.ready = got.size >= 4;
        cb({ ...s });
      };
      const err = (e) => onError && onError(e);
      const offs = [
        onSnapshot(collection(db, 'challans'), (q) => ((s.challans = q.docs.map(plain)), send('c')), err),
        onSnapshot(collection(db, 'parties'), (q) => ((s.parties = q.docs.map(plain)), send('p')), err),
        onSnapshot(collection(db, 'items'), (q) => ((s.items = q.docs.map(plain)), send('i')), err),
        onSnapshot(doc(db, 'settings', 'main'), (d) => ((s.settings = d.exists() ? d.data() : null), send('s')), err),
        onSnapshot(doc(db, 'settings', 'review'), (d) => ((s.review = d.exists() ? d.data() : {}), cb({ ...s })), err),
        onSnapshot(query(collection(db, 'log'), orderBy('at', 'desc'), limit(300)), (q) => ((s.log = q.docs.map(plain)), cb({ ...s })), err),
      ];
      return () => offs.forEach((f) => f());
    },
    async write(writes) {
      const b = writeBatch(db);
      for (const w of writes) {
        const data = { ...w.data };
        for (const k of Object.keys(data)) if (data[k] === '__now__') data[k] = serverTimestamp();
        const ref = w.col === 'settings' ? doc(db, 'settings', 'main') : w.col === 'review' ? doc(db, 'settings', 'review') : doc(db, w.col, w.id);
        if (w.col === 'settings' || w.col === 'review' || w.merge) b.set(ref, data, { merge: true });
        else b.set(ref, data);
      }
      // Don't wait for the server: offline saves reach Firebase later. Report a refusal.
      return b.commit();
    },
    onUser(cb) {
      return onAuthStateChanged(auth, (u) => cb(u ? { email: u.email } : null));
    },
    signIn: (email, password) => signInWithEmailAndPassword(auth, email, password),
    signOut: () => signOut(auth),
  };
}
