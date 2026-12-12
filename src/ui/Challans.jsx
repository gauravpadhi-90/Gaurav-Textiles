import { useState, useMemo } from 'preact/hooks';
import { t } from '../i18n.js';
import { challans, parties, qualities, saveChallan, deleteChallan, blankChallan, db } from '../store/index.js';
import { search, totalMeters, partiesIn } from '../lib/challans.js';
import { findParty } from '../lib/parties.js';
import { nice } from '../lib/dates.js';
import { meters, cleanMeters } from '../lib/money.js';
import { route, go, say, confirmBox, Sheet, Field, Empty, PageHead, Seg } from './common.jsx';

export function ChallanRow({ c }) {
  return (
    <a class="row-item" href={'#/challans/' + encodeURIComponent(c.id)}>
      <span class="chip no">#{c.no}</span>
      <span class="grow">
        <b>{c.party}</b>
        <small>
          {nice(c.date)} · {t('ch.lotsCount', { n: (c.lots || []).length })} · {(c.lots || []).map((l) => l.quality).filter((q, i, a) => a.indexOf(q) === i).join(', ')}
        </small>
      </span>
      <span class="right">
        <b>{meters(totalMeters(c))} m</b>
        {c.bill ? <span class="tag ok">{t('bill.no', { no: c.bill.no })}</span> : <span class="tag wait">{t('ch.unbilled')}</span>}
      </span>
    </a>
  );
}

export function Challans() {
  const [q, setQ] = useState('');
  const [show, setShow] = useState('all');
  const { id } = route.value;
  const all = challans.value;
  const list = useMemo(() => {
    let l = search(all, q);
    if (show === 'open') l = l.filter((c) => !c.bill);
    if (show === 'done') l = l.filter((c) => c.bill);
    return l;
  }, [all, q, show]);
  const editing = id && id !== 'new' ? all.find((c) => c.id === id) : null;
  const open = all.filter((c) => !c.bill).length;

  return (
    <section class="page">
      <PageHead title={t('ch.title')}>
        <button class="btn primary" onClick={() => go('challans/new')}>
          + {t('ch.new')}
        </button>
      </PageHead>
      <div class="toolbar">
        <input class="search" type="search" placeholder={t('ch.search')} value={q} onInput={(e) => setQ(e.target.value)} />
        <Seg
          value={show}
          onChange={setShow}
          options={[
            { id: 'all', label: t('ch.all') },
            { id: 'open', label: t('ch.open'), count: open },
            { id: 'done', label: t('ch.done') },
          ]}
        />
      </div>
      <div class="card list">
        {list.slice(0, 300).map((c) => (
          <ChallanRow c={c} />
        ))}
        {!list.length ? <Empty>{all.length ? t('ch.noMatch') : t('ch.none')}</Empty> : null}
      </div>
      {id === 'new' ? <ChallanForm onClose={() => go('challans')} /> : null}
      {editing ? <ChallanForm editing={editing} onClose={() => go('challans')} /> : null}
    </section>
  );
}

const blankLot = (quality = '') => ({ lot: '', pch: '', quality, meters: '' });

function ChallanForm({ editing, onClose }) {
  const start = () =>
    editing
      ? { no: editing.no, date: editing.date, party: editing.party, lots: editing.lots.map((l) => ({ ...l, meters: String(l.meters) })) }
      : blankChallan(lastUsed());
  const [form, setForm] = useState(start);
  const [errors, setErrors] = useState({});
  const [warnings, setWarnings] = useState([]);
  const [busy, setBusy] = useState(false);
  const locked = !!(editing && editing.bill);

  const partyNames = useMemo(() => {
    const names = parties.value.map((p) => p.name);
    for (const n of partiesIn(db.value.challans)) if (!names.includes(n)) names.push(n);
    return names;
  }, [parties.value, db.value.challans]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setLot = (i, k, v) => setForm((f) => ({ ...f, lots: f.lots.map((l, j) => (j === i ? { ...l, [k]: v } : l)) }));
  const addLot = () => setForm((f) => ({ ...f, lots: [...f.lots, blankLot(f.lots.length ? f.lots[f.lots.length - 1].quality : '')] }));
  const removeLot = (i) => setForm((f) => ({ ...f, lots: f.lots.length > 1 ? f.lots.filter((_, j) => j !== i) : [blankLot()] }));
  const total = form.lots.reduce((s, l) => s + (cleanMeters(l.meters) || 0), 0);
  const newParty = form.party.trim() && !findParty(parties.value, form.party);

  async function save(next) {
    if (locked) return;
    // A lot already on another challan is a warning: the first tap shows it, a second tap saves.
    setBusy(true);
    try {
      const res = await saveChallan(form, editing, warnings.map((w) => w.lot));
      setErrors(res.errors || {});
      setWarnings(res.warnings || []);
      if (!res.ok) return;
      remember(form);
      say(t('ch.saved'));
      if (next) {
        setForm(blankChallan({ ...lastUsed(), keepDate: true }));
        setWarnings([]);
      } else onClose();
    } catch (e) {
      say(t('saveFailed'), 'bad');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!(await confirmBox(t('ch.deleteAsk', { no: editing.no }), t('ch.delete')))) return;
    try {
      await deleteChallan(editing);
      say(t('ch.deleted'));
      onClose();
    } catch (e) {
      say(t('saveFailed'), 'bad');
    }
  }

  return (
    <Sheet title={editing ? t('ch.edit') + ' #' + editing.no : t('ch.new')} onClose={onClose} wide>
      {locked ? <div class="banner info">{t('ch.lockedBilled', { no: editing.bill.no })}</div> : null}
      <fieldset disabled={locked || busy}>
        <div class="grid3">
          <Field label={t('ch.no')} error={errors.no}>
            <input inputmode="numeric" value={form.no} onInput={(e) => set('no', e.target.value)} />
          </Field>
          <Field label={t('ch.date')} error={errors.date}>
            <input type="date" value={form.date} onInput={(e) => set('date', e.target.value)} />
          </Field>
          <Field label={t('ch.party')} error={errors.party} hint={newParty ? t('warn.newParty') : ''}>
            <input list="party-names" value={form.party} onInput={(e) => set('party', e.target.value)} autocomplete="off" />
            <datalist id="party-names">
              {partyNames.map((n) => (
                <option value={n} />
              ))}
            </datalist>
          </Field>
        </div>

        <h3 class="sub">{t('ch.lots')}</h3>
        <datalist id="quality-names">
          {qualities.value.map((q) => (
            <option value={q} />
          ))}
        </datalist>
        <div class="lots">
          {form.lots.map((l, i) => (
            <div class="lot">
              <span class="lot-n">{i + 1}</span>
              <Field label={t('ch.lot')} error={errors['lot' + i]}>
                <input inputmode="numeric" value={l.lot} onInput={(e) => setLot(i, 'lot', e.target.value)} />
              </Field>
              <Field label={t('ch.pch')}>
                <input inputmode="numeric" value={l.pch} onInput={(e) => setLot(i, 'pch', e.target.value)} />
              </Field>
              <Field label={t('ch.quality')} error={errors['quality' + i]}>
                <input list="quality-names" value={l.quality} onInput={(e) => setLot(i, 'quality', e.target.value)} autocomplete="off" />
              </Field>
              <Field label={t('ch.meters')} error={errors['meters' + i]}>
                <input inputmode="decimal" value={l.meters} onInput={(e) => setLot(i, 'meters', e.target.value)} />
              </Field>
              <button type="button" class="icon-btn" aria-label={t('ch.removeLot')} title={t('ch.removeLot')} onClick={() => removeLot(i)}>
                ✕
              </button>
            </div>
          ))}
        </div>
        {errors.lots ? <p class="err">{t(errors.lots)}</p> : null}
        <button type="button" class="btn ghost" onClick={addLot}>
          + {t('ch.addLot')}
        </button>
      </fieldset>

      {warnings.map((w) => (
        <div class="banner warn">{t(w.key, w)}</div>
      ))}

      <div class="form-foot">
        <span class="total">
          {t('ch.total')}: <b>{meters(Math.round(total * 100) / 100)} m</b>
        </span>
        <span class="grow" />
        {editing && !locked ? (
          <button class="btn danger ghost" onClick={remove}>
            {t('ch.delete')}
          </button>
        ) : null}
        {!editing ? (
          <button class="btn" disabled={busy} onClick={() => save(true)}>
            {t('ch.saveNext')}
          </button>
        ) : null}
        {!locked ? (
          <button class="btn primary" disabled={busy} onClick={() => save(false)}>
            {busy ? t('saving') : t('ch.save')}
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}

// The next challan usually has the same date, party and quality as the last one typed.
const LAST = 'gt-last-challan';
function remember(form) {
  try {
    const l = form.lots.filter((x) => x.quality);
    localStorage.setItem(LAST, JSON.stringify({ date: form.date, party: form.party.trim(), quality: l.length ? l[l.length - 1].quality.toUpperCase() : '' }));
  } catch (e) {
    /* ignore */
  }
}
function lastUsed() {
  try {
    return JSON.parse(localStorage.getItem(LAST)) || null;
  } catch (e) {
    return null;
  }
}
