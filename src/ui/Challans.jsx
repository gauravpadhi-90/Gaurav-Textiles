import { useState, useMemo, useEffect, useRef } from 'preact/hooks';
import { t } from '../i18n.js';
import { challans, parties, saveChallan, deleteChallan, blankChallan, db } from '../store/index.js';
import { search, totalMeters, partiesIn } from '../lib/challans.js';
import { findParty } from '../lib/parties.js';
import { QualitySelect, PickSelect } from './QualitySelect.jsx';
import { nice, dmy } from '../lib/dates.js';
import { meters, cleanMeters, inr } from '../lib/money.js';
import { listRows, listTotals, sortRows, moveCell, LIST_COLS } from '../lib/challanList.js';
import { route, go, say, confirmBox, Sheet, Field, Empty, PageHead, Seg } from './common.jsx';
import { remember, lastUsed } from './lastChallan.js';
import { ChallanTable } from './ChallanTable.jsx';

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

// The challans as a table, one row per lot, like the Item Details sheet of the Vyapar
// sale report. Tap a column name to sort by it (again to reverse). Click a cell to mark it,
// arrow keys move the mark (for checking against the paper challans). Double-click a row,
// or press Enter on the marked cell, to open its challan.
const COL_HEAD = { date: 'ch.date', party: 'ch.party', item: 'bill.item', pch: 'tbl.pch', lot: 'ch.lot', no: 'tbl.no', meters: 'rp.meters', rate: 'bill.rate', amount: 'bill.amount', bill: 'ch.billed' };
const NUM_COL = new Set(['meters', 'rate', 'amount']);

function cellOf(r, k) {
  switch (k) {
    case 'date':
      return dmy(r.date);
    case 'no':
      return <b>{r.no}</b>;
    case 'meters':
      return meters(r.meters);
    case 'rate':
      return r.rate == null ? <span class="tag wait">{t('tbl.noRateShort')}</span> : r.rate.toFixed(2);
    case 'amount':
      return r.amount == null ? '—' : inr(r.amount, { sign: false });
    case 'bill':
      return r.bill ? <span class="tag ok">{t('bill.no', { no: r.bill.no })}</span> : <span class="tag wait">{t('ch.unbilled')}</span>;
    default:
      return r[k];
  }
}

function ChallanList({ list }) {
  const [sort, setSort] = useState({ key: null, dir: 'asc' });
  const [cell, setCell] = useState(null); // { r, c } of the marked cell
  const box = useRef();
  const base = useMemo(() => listRows(list, parties.value), [list, parties.value]);
  const rows = useMemo(() => sortRows(base, sort.key, sort.dir), [base, sort]);
  const tot = listTotals(rows);
  const open = (id) => go('challans/' + encodeURIComponent(id));
  const mark = cell && cell.r < rows.length ? cell : null;

  const sortBy = (k) => setSort((s) => (s.key === k ? { key: k, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: 'asc' }));

  // Keep the marked cell in view as the arrow keys move it.
  useEffect(() => {
    if (!mark || !box.current) return;
    const td = box.current.querySelector(`[data-cell="${mark.r}-${mark.c}"]`);
    if (td && td.scrollIntoView) td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [mark && mark.r, mark && mark.c]);

  function onKey(e) {
    if (e.key === 'Enter' && mark) {
      e.preventDefault();
      open(rows[mark.r].id);
      return;
    }
    if (e.key === 'Escape') return setCell(null);
    const next = moveCell(mark, e.key, rows.length, LIST_COLS.length);
    if (next) {
      e.preventDefault();
      setCell(next);
    }
  }

  return (
    <>
    <p class="tbl-help">{t('cl.help')}</p>
    <div class="card table-wrap ch-list" ref={box} tabIndex={0} onKeyDown={onKey}>
      <table>
        <thead>
          <tr>
            {LIST_COLS.map((k) => {
              const on = sort.key === k;
              return (
                <th class={(NUM_COL.has(k) ? 'num ' : '') + 'sortable' + (on ? ' sorted' : '')} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => sortBy(k)}>
                  {t(COL_HEAD[k])}
                  <span class="arrow">{on ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ' ↕'}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr class={r.first ? 'first' : ''} onDblClick={() => open(r.id)}>
              {LIST_COLS.map((k, ci) => (
                <td
                  data-cell={ri + '-' + ci}
                  class={(NUM_COL.has(k) ? 'num' : '') + (k === 'party' ? ' c-party' : '') + (mark && mark.r === ri && mark.c === ci ? ' marked' : '')}
                  onClick={() => setCell({ r: ri, c: ci })}
                >
                  {cellOf(r, k)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={6}>
              <b>{t('ch.total')}</b>
            </td>
            <td class="num">
              <b>{meters(tot.meters)}</b>
            </td>
            <td />
            <td class="num">
              <b>{inr(tot.amount)}</b>
            </td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
    </>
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
  const editing = id && id !== 'new' && id !== 'table' ? all.find((c) => c.id === id) : null;
  const open = all.filter((c) => !c.bill).length;

  return (
    <section class="page wide">
      <PageHead title={t('ch.title')}>
        <button class="btn" onClick={() => go('challans/table')}>
          ▦ {t('ch.table')}
        </button>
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
      {list.length ? (
        <ChallanList list={list.slice(0, 300)} />
      ) : (
        <div class="card list">
          <Empty>{all.length ? t('ch.noMatch') : t('ch.none')}</Empty>
        </div>
      )}
      {id === 'new' ? <ChallanForm onClose={() => go('challans')} /> : null}
      {id === 'table' ? <ChallanTable onClose={() => go('challans')} /> : null}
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
    return names.sort((a, b) => a.localeCompare(b));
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
            <PickSelect list={partyNames} placeholder={t('ch.pickParty')} value={form.party} onPick={(v) => set('party', v)} />
          </Field>
        </div>

        <h3 class="sub">{t('ch.lots')}</h3>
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
                <QualitySelect party={form.party} value={l.quality} onPick={(q) => setLot(i, 'quality', q)} />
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
