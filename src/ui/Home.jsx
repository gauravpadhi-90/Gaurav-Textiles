import { t } from '../i18n.js';
import { challans, toMake, made } from '../store/index.js';
import { todayIST, monthOf, nice } from '../lib/dates.js';
import { totalMeters } from '../lib/challans.js';
import { inr, meters } from '../lib/money.js';
import { go } from './common.jsx';
import { ChallanRow } from './Challans.jsx';
import { canInstall, installed, install } from './install.js';

export function Home() {
  const today = todayIST();
  const month = monthOf(today);
  const list = challans.value;
  const sum = (arr) => Math.round(arr.reduce((s, c) => s + totalMeters(c), 0) * 100) / 100;
  const todays = list.filter((c) => c.date === today);
  const months = list.filter((c) => monthOf(c.date) === month);
  const waiting = toMake.value;
  const noRate = waiting.filter((b) => b.missingRate);
  const billedThisMonth = made.value.filter((b) => monthOf(b.date) === month);
  const billedValue = billedThisMonth.reduce((s, b) => s + (b.amount || 0), 0);

  return (
    <section class="page">
      <div class="page-head">
        <h1>{nice(today)}</h1>
        <button class="btn primary" onClick={() => go('challans/new')}>
          + {t('home.newChallan')}
        </button>
      </div>

      <div class="stats">
        <div class="stat">
          <span class="stat-label">{t('home.today')}</span>
          <b class="stat-value">{meters(sum(todays))}</b>
          <span class="stat-sub">
            {t('home.meters')} · {todays.length} {t('home.challans')}
          </span>
        </div>
        <div class="stat">
          <span class="stat-label">{t('home.month')}</span>
          <b class="stat-value">{meters(sum(months))}</b>
          <span class="stat-sub">
            {t('home.meters')} · {months.length} {t('home.challans')}
          </span>
        </div>
        <button class={'stat link' + (waiting.length ? ' accent' : '')} onClick={() => go('bills')}>
          <span class="stat-label">{t('home.toBill')}</span>
          <b class="stat-value">{waiting.length}</b>
          <span class="stat-sub">
            {t('home.bills')} · {inr(waiting.reduce((s, b) => s + b.total, 0), { decimals: 0 })}
          </span>
        </button>
        <div class="stat">
          <span class="stat-label">
            {t('bill.made')} · {t('home.month')}
          </span>
          <b class="stat-value">{billedThisMonth.length}</b>
          <span class="stat-sub">{inr(billedValue, { decimals: 0 })}</span>
        </div>
      </div>

      {canInstall.value && !installed.value ? (
        <div class="banner info row">
          <span class="grow">{t('install.why')}</span>
          <button class="btn primary" onClick={install}>
            {t('install.go')}
          </button>
        </div>
      ) : null}

      {noRate.length ? (
        <div class="banner warn">
          {t('home.noRate')}: {[...new Set(noRate.map((b) => b.party))].join(', ')}{' '}
          <a href="#/parties">{t('bill.addRate')} →</a>
        </div>
      ) : null}

      <h2 class="section-title">{t('home.recent')}</h2>
      <div class="card list">
        {list.slice(0, 8).map((c) => (
          <ChallanRow c={c} />
        ))}
        {!list.length ? <div class="empty">{t('ch.none')}</div> : null}
      </div>
    </section>
  );
}
