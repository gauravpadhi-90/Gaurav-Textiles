import { useState } from 'preact/hooks';
import { t } from '../i18n.js';
import { challans, parties } from '../store/index.js';
import { monthOf, niceMonth, addMonths, todayIST, dmy } from '../lib/dates.js';
import { findParty, rateOn, nameKey } from '../lib/parties.js';
import { lineAmount, inr, meters } from '../lib/money.js';
import { download, Empty, PageHead } from './common.jsx';

export function Reports() {
  const [month, setMonth] = useState(monthOf(todayIST()));
  const list = challans.value.filter((c) => monthOf(c.date) === month);
  const ps = parties.value;

  const rows = [];
  for (const c of list) {
    const p = findParty(ps, c.party);
    for (const l of c.lots || []) {
      const rate = rateOn(p, l.quality, c.date);
      rows.push({ c, l, rate, amount: rate == null ? 0 : lineAmount(Number(l.meters), rate) });
    }
  }
  const group = (keyOf, labelOf) => {
    const m = new Map();
    for (const r of rows) {
      const k = keyOf(r);
      if (!m.has(k)) m.set(k, { label: labelOf(r), challans: new Set(), meters: 0, billed: 0, value: 0 });
      const g = m.get(k);
      g.challans.add(r.c.id);
      g.meters += Number(r.l.meters);
      if (r.c.bill) g.billed += Number(r.l.meters);
      g.value += r.amount;
    }
    return [...m.values()].sort((a, b) => b.meters - a.meters);
  };
  const byParty = group((r) => nameKey(r.c.party), (r) => r.c.party);
  const byQuality = group((r) => nameKey(r.l.quality), (r) => r.l.quality);
  // Firms of one company are added up under their group; a firm with no group stands alone.
  const groupOf = (r) => {
    const p = findParty(ps, r.c.party);
    return p && p.group ? p.group : '';
  };
  const byGroup = group((r) => nameKey(groupOf(r) || r.c.party), (r) => groupOf(r) || r.c.party);
  const hasGroups = ps.some((p) => p.group);
  const total = rows.reduce((s, r) => s + Number(r.l.meters), 0);
  const value = rows.reduce((s, r) => s + r.amount, 0);

  function csv() {
    const head = ['Challan', 'Date', 'Party', 'Group', 'Lot', 'Party challan', 'Quality', 'Meters', 'Rate', 'Amount', 'Bill no', 'Bill date'];
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [head.join(',')];
    for (const r of rows)
      lines.push(
        [r.c.no, dmy(r.c.date), r.c.party, groupOf(r), r.l.lot, r.l.pch, r.l.quality, r.l.meters, r.rate ?? '', r.rate == null ? '' : (r.amount / 100).toFixed(2), r.c.bill ? r.c.bill.no : '', r.c.bill ? dmy(r.c.bill.date) : '']
          .map(q)
          .join(','),
      );
    download(`gaurav-textile-${month}.csv`, lines.join('\n'));
  }

  return (
    <section class="page">
      <PageHead title={t('rp.title')}>
        <button class="btn" onClick={csv} disabled={!rows.length}>
          ↓ {t('rp.csv')}
        </button>
      </PageHead>
      <div class="month-pick">
        <button class="icon-btn" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}>
          ‹
        </button>
        <b>{niceMonth(month)}</b>
        <button class="icon-btn" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}>
          ›
        </button>
      </div>
      {!rows.length ? (
        <Empty>{t('rp.empty')}</Empty>
      ) : (
        <>
          <div class="stats">
            <div class="stat">
              <span class="stat-label">{t('rp.challans')}</span>
              <b class="stat-value">{list.length}</b>
            </div>
            <div class="stat">
              <span class="stat-label">{t('rp.meters')}</span>
              <b class="stat-value">{meters(Math.round(total * 100) / 100)}</b>
            </div>
            <div class="stat">
              <span class="stat-label">
                {t('rp.value')} ({t('rp.gstExtra')})
              </span>
              <b class="stat-value">{inr(value, { decimals: 0 })}</b>
            </div>
          </div>
          {hasGroups ? <Table title={t('rp.byGroup')} rows={byGroup} /> : null}
          <Table title={t('rp.byParty')} rows={byParty} />
          <Table title={t('rp.byQuality')} rows={byQuality} />
        </>
      )}
    </section>
  );
}

function Table({ title, rows }) {
  const max = Math.max(...rows.map((r) => r.meters), 1);
  return (
    <>
      <h2 class="section-title">{title}</h2>
      <div class="card table-wrap">
        <table class="report">
          <thead>
            <tr>
              <th />
              <th class="num">{t('rp.challans')}</th>
              <th class="num">{t('rp.meters')}</th>
              <th class="num">{t('rp.billed')}</th>
              <th class="num">{t('rp.value')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr>
                <td>
                  {r.label}
                  <span class="bar" style={{ width: (r.meters / max) * 100 + '%' }} />
                </td>
                <td class="num">{r.challans.size}</td>
                <td class="num">{meters(Math.round(r.meters * 100) / 100)}</td>
                <td class="num">{meters(Math.round(r.billed * 100) / 100)}</td>
                <td class="num">{inr(r.value, { decimals: 0 })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
