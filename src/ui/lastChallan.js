// The next challan usually has the same date, party and quality as the last one typed.
const LAST = 'gt-last-challan';

export function remember(form) {
  try {
    const l = form.lots.filter((x) => x.quality);
    localStorage.setItem(LAST, JSON.stringify({ date: form.date, party: form.party.trim(), quality: l.length ? l[l.length - 1].quality.toUpperCase() : '' }));
  } catch (e) {
    /* ignore */
  }
}

export function lastUsed() {
  try {
    return JSON.parse(localStorage.getItem(LAST)) || null;
  } catch (e) {
    return null;
  }
}
