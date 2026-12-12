// Money is worked out in paise (whole numbers), so 2813 m x Rs 1.60 is exactly Rs 4,500.80.
// Meters are kept to 2 decimals.

export const toPaise = (rupees) => Math.round(Number(rupees || 0) * 100);
export const toRupees = (paise) => Math.round(paise) / 100;

// Meters as a clean number with at most 2 decimals; null when not a positive number.
export function cleanMeters(v) {
  const n = Number(String(v == null ? '' : v).replace(/,/g, '').trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

// A rate per meter in rupees, up to 2 decimals; null when not a positive number.
export function cleanRate(v) {
  const n = Number(String(v == null ? '' : v).replace(/,/g, '').trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

// Line amount in paise: meters x rate, rounded to the paisa.
export const lineAmount = (meters, rate) => Math.round(meters * rate * 100);

// Indian grouping: 1,23,456.80
export function inr(paise, { sign = true, decimals = 2 } = {}) {
  const neg = paise < 0;
  const r = Math.abs(paise) / 100;
  const fixed = r.toFixed(decimals);
  const [whole, frac] = fixed.split('.');
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3);
  const grouped = (rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' : '') + last3;
  return (neg ? '-' : '') + (sign ? '₹ ' : '') + grouped + (frac ? '.' + frac : '');
}

export function meters(m) {
  const n = Number(m || 0);
  return n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}
