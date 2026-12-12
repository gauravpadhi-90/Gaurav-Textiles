import { useState } from 'preact/hooks';
import { t } from '../i18n.js';
import { parties, db, qualities, saveParty, removeRate } from '../store/index.js';
import { partiesIn } from '../lib/challans.js';
import { findParty, rateOn, stateOf, HOME_STATE } from '../lib/parties.js';
import { todayIST, nice } from '../lib/dates.js';
import { route, go, say, Sheet, Field, Empty, PageHead } from './common.jsx';

export function Parties() {
  const list = parties.value;
  const { id } = route.value;
  const loose = partiesIn(db.value.challans).filter((n) => !findParty(list, n));
  const today = todayIST();
  let editing = null;
  let newName = '';
  const isNew = id === 'new' || id.startsWith('new:');
  if (isNew) newName = id.slice(4);
  else if (id) editing = list.find((p) => p.id === id) || null;

  return (
    <section class="page">
      <PageHead title={t('pt.title')}>
        <button class="btn primary" onClick={() => go('parties/new')}>
          + {t('pt.add')}
        </button>
      </PageHead>
      {loose.length ? (
        <div class="banner warn">
          {t('pt.fromChallans')}:{' '}
          {loose.map((n) => (
            <a class="pill" href={'#/parties/new:' + encodeURIComponent(n)}>
              + {n}
            </a>
          ))}
        </div>
      ) : null}
      <div class="card list">
        {list.map((p) => {
          const r = rateOn(p, '', today);
          const extra = Object.keys(p.qualityRates || {}).length;
          return (
            <a class="row-item" href={'#/parties/' + encodeURIComponent(p.id)}>
              <span class="avatar">{p.name.slice(0, 1).toUpperCase()}</span>
              <span class="grow">
                <b>{p.name}</b>
                <small>
                  {p.gstin || 'GSTIN —'}
                  {p.gstin && stateOf(p.gstin) !== HOME_STATE ? ' · IGST' : ''}
                </small>
              </span>
              <span class="right">
                {r != null ? <b>₹ {r.toFixed(2)}/m</b> : <span class="tag wait">{t('pt.noRate')}</span>}
                {extra ? <small>+{extra} {t('ch.quality')}</small> : null}
              </span>
            </a>
          );
        })}
        {!list.length ? <Empty>{t('pt.none')}</Empty> : null}
      </div>
      {id && (editing || isNew) ? <PartyForm editing={editing} name={newName} onClose={() => go('parties')} /> : null}
    </section>
  );
}

function PartyForm({ editing, name, onClose }) {
  const [form, setForm] = useState({
    name: editing ? editing.name : name || '',
    gstin: editing ? editing.gstin || '' : '',
    address: editing ? editing.address || '' : '',
    newRate: '',
    newRateFrom: todayIST(),
    newRateQuality: '',
  });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await saveParty(form, editing);
      setErrors(res.errors || {});
      if (res.ok) {
        say(t('pt.saved'));
        onClose();
      }
    } catch (x) {
      say(t('saveFailed'), 'bad');
    }
    setBusy(false);
  }

  const rateRows = [];
  if (editing) {
    for (const r of editing.rates || []) rateRows.push({ q: '', ...r });
    for (const [q, list] of Object.entries(editing.qualityRates || {})) for (const r of list) rateRows.push({ q, ...r });
  }

  return (
    <Sheet title={editing ? t('pt.edit') : t('pt.add')} onClose={onClose}>
      <form onSubmit={save}>
        <Field label={t('pt.name')} error={errors.name}>
          <input value={form.name} onInput={(e) => set('name', e.target.value)} />
        </Field>
        <Field label={t('pt.gstin')} error={errors.gstin}>
          <input value={form.gstin} onInput={(e) => set('gstin', e.target.value.toUpperCase())} maxLength={15} autocapitalize="characters" />
        </Field>
        <Field label={t('pt.address')}>
          <textarea rows={2} value={form.address} onInput={(e) => set('address', e.target.value)} />
        </Field>

        <h3 class="sub">{t('pt.rates')}</h3>
        {rateRows.length ? (
          <div class="card list tight">
            {rateRows
              .sort((a, b) => (a.q === b.q ? (a.from < b.from ? 1 : -1) : a.q < b.q ? -1 : 1))
              .map((r) => (
                <div class="row-item">
                  <span class="grow">
                    <b>₹ {Number(r.rate).toFixed(2)}/m</b>
                    <small>
                      {r.q ? r.q.toUpperCase() : t('pt.anyQuality')} · {nice(r.from)}
                    </small>
                  </span>
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label="✕"
                    onClick={async () => {
                      await removeRate(editing, r.q, r.from);
                      onClose();
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
          </div>
        ) : null}
        <div class="grid3">
          <Field label={t('pt.addRate') + ' (₹/m)'} error={errors.newRate}>
            <input inputmode="decimal" placeholder="1.60" value={form.newRate} onInput={(e) => set('newRate', e.target.value)} />
          </Field>
          <Field label={t('pt.rateFrom')} error={errors.newRateFrom}>
            <input type="date" value={form.newRateFrom} onInput={(e) => set('newRateFrom', e.target.value)} />
          </Field>
          <Field label={t('pt.qualityRate')}>
            <select value={form.newRateQuality} onChange={(e) => set('newRateQuality', e.target.value)}>
              <option value="">{t('pt.anyQuality')}</option>
              {qualities.value.map((q) => (
                <option value={q}>{q}</option>
              ))}
            </select>
          </Field>
        </div>
        <div class="row end">
          <button type="button" class="btn ghost" onClick={onClose}>
            {t('cancel')}
          </button>
          <button class="btn primary" disabled={busy}>
            {busy ? t('saving') : t('pt.save')}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
