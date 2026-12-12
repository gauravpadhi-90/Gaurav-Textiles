// Dates are kept as 'YYYY-MM-DD' strings in India time.

export function todayIST(now = Date.now()) {
  const d = new Date(now + 5.5 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

// 2026-06-25 -> 25/06/2026 (as on the bill)
export function dmy(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// 2026-06-25 -> 25 Jun 2026
export function nice(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

export const monthOf = (iso) => (iso || '').slice(0, 7);

// 2026-06 -> Jun 2026
export function niceMonth(ym) {
  const [y, m] = ym.split('-');
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(Date.parse(s));
