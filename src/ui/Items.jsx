import { useState } from 'preact/hooks';
import { t } from '../i18n.js';
import { items, parties, settings, saveItem } from '../store/index.js';
import { rateRecord } from '../lib/parties.js';
import { UNITS, KINDS, GST_RATES, unitLabel } from '../lib/items.js';
import { todayIST, nice } from '../lib/dates.js';
import { route, go, say, Sheet, Field, Empty, PageHead } from './common.jsx';

// The item master: one row per cloth quality, with its unit, HSN and GST.
// Rates are set per party (on the party's page); here each item shows what every party pays today.
export function Items() {
  const list = items.value;
  const { id } = route.value;
  const today = todayIST();
  const editing = id === 'new' ? null : list.find((i) => i.id === id) || null;
  const unsaved = list.filter((i) => i.auto).length;
  return (
    <section class="page">
      <PageHead title={t('it.title')}>
        <button class="btn primary" onClick={() => go('items/new')}>
          + {t('it.add')}
        </button>
      </PageHead>
      <p class="note">{t('it.note')}</p>
      {unsaved ? <div class="banner warn">{t('it.unsavedNote', { n: unsaved })}</div> : null}
      <div class="card list">
        {list.map((i) => {
          const withRate = parties.value.filter((p) => rateRecord(p, i.name, today)).length;
          return (
            <a class="row-item" href={'#/items/' + encodeURIComponent(i.id)}>
              <span class="avatar">{i.name.slice(0, 1)}</span>
              <span class="grow">
                <b>{i.name}</b>
                <small>
                  {i.code ? i.code + ' · ' : ''}HSN {i.hsn} · GST {i.gst}% · {t('it.unit.' + i.unit)} · {t('it.kind.' + i.kind)}
                </small>
              </span>
              <span class="right">
                {i.auto ? <span class="tag wait">{t('it.unsaved')}</span> : null}
                <small>{t('it.partiesWithRate', { n: withRate })}</small>
              </span>
            </a>
          );
        })}
        {!list.length ? <Empty>{t('it.none')}</Empty> : null}
      </div>
      {id && (editing || id === 'new') ? <ItemForm editing={editing} onClose={() => go('items')} /> : null}
    </section>
  );
}

function ItemForm({ editing, onClose }) {
  const s = settings.value;
  const [form, setForm] = useState({
    name: editing ? editing.name : '',
    code: editing ? editing.code || '' : '',
    unit: editing ? editing.unit : 'm',
    kind: editing ? editing.kind : 'service',
    hsn: editing ? editing.hsn : s.hsn,
    gst: String(editing ? editing.gst : s.gst),
  });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const today = todayIST();

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await saveItem(form, editing);
      setErrors(res.errors || {});
      if (res.ok) {
        say(t('it.saved'));
        onClose();
      }
    } catch (x) {
      say(t('saveFailed'), 'bad');
    }
    setBusy(false);
  }

  const rows = editing ? parties.value.map((p) => ({ p, r: rateRecord(p, editing.name, today) })) : [];

  return (
    <Sheet title={editing && !editing.auto ? t('it.edit') : t('it.add')} onClose={onClose}>
      <form onSubmit={save}>
        {editing && editing.auto ? <div class="banner info">{t('it.autoNote')}</div> : null}
        <div class="grid2">
          <Field label={t('it.name')} error={errors.name}>
            <input value={form.name} onInput={(e) => set('name', e.target.value.toUpperCase())} autocapitalize="characters" />
          </Field>
          <Field label={t('it.code')}>
            <input value={form.code} onInput={(e) => set('code', e.target.value.toUpperCase())} />
          </Field>
          <Field label={t('it.unit')}>
            <select value={form.unit} onChange={(e) => set('unit', e.target.value)}>
              {UNITS.map((u) => (
                <option value={u}>{t('it.unit.' + u)}</option>
              ))}
            </select>
          </Field>
          <Field label={t('it.kind')}>
            <select value={form.kind} onChange={(e) => set('kind', e.target.value)}>
              {KINDS.map((k) => (
                <option value={k}>{t('it.kind.' + k)}</option>
              ))}
            </select>
          </Field>
          <Field label={t('it.hsn')} error={errors.hsn}>
            <input inputmode="numeric" value={form.hsn} onInput={(e) => set('hsn', e.target.value)} />
          </Field>
          <Field label={t('it.gst')} error={errors.gst}>
            <select value={form.gst} onChange={(e) => set('gst', e.target.value)}>
              {GST_RATES.map((g) => (
                <option value={String(g)}>{g}%</option>
              ))}
            </select>
          </Field>
        </div>

        {editing ? (
          <>
            <h3 class="sub">{t('it.ratesToday')}</h3>
            <div class="card list tight">
              {rows.map(({ p, r }) => (
                <a class="row-item" href={'#/parties/' + encodeURIComponent(p.id)}>
                  <span class="grow">
                    <b>{p.name}</b>
                    <small>{r ? t('it.since', { date: nice(r.from) }) : t('it.noRateParty')}</small>
                  </span>
                  <span class="right">
                    {r ? <b>₹ {Number(r.rate).toFixed(2)}/{unitLabel(editing.unit)}</b> : <span class="tag wait">{t('pt.noRate')}</span>}
                  </span>
                </a>
              ))}
              {!rows.length ? <Empty>{t('pt.none')}</Empty> : null}
            </div>
          </>
        ) : null}

        <div class="row end">
          <button type="button" class="btn ghost" onClick={onClose}>
            {t('cancel')}
          </button>
          <button class="btn primary" disabled={busy}>
            {busy ? t('saving') : t('it.save')}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
