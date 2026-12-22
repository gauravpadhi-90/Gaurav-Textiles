import { useState, useMemo, useEffect, useRef } from 'preact/hooks';
import { t } from '../i18n.js';
import { challans, parties, saveChallan, deleteChallan, blankChallan, db, review, setReviewMark, setMissing } from '../store/index.js';
import { search, totalMeters, partiesIn, noKey } from '../lib/challans.js';
import { findParty } from '../lib/parties.js';
import { QualitySelect, PickSelect } from './QualitySelect.jsx';
import { nice, dmy, fyOf, todayIST } from '../lib/dates.js';
import { meters, cleanMeters, inr } from '../lib/money.js';
import { listRows, listTotals, sortRows, moveCell, cleanOrder, isCheckCol, LIST_COLS, withMissing, missingKey } from '../lib/challanList.js';
import { route, go, say, confirmBox, Sheet, Field, Empty, PageHead, Seg, More } from './common.jsx';
import { remember, lastUsed } from './lastChallan.js';
import { ChallanTable, moveCol } from './ChallanTable.jsx';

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
// sale report, for checking against the paper challans:
// - tap a column name to sort by it (again to reverse); drag its ⠿ to move the column (order kept on this device)
// - click a cell to mark it; arrow keys move the mark; Space turns the cell light red (a mistake) or back
// - tick the box at the start of a row when it matches the paper (Space on the box does the same)
// - double-click a row, or Enter, opens its challan
// Ticks and red cells are review marks saved in the app (settings/review); the challans don't change.
const COL_HEAD = { bill: 'cl.billNo', billDate: 'cl.billDate', party: 'ch.party', no: 'tbl.no', date: 'ch.date', lot: 'ch.lot', item: 'ch.quality', pch: 'tbl.pch', meters: 'ch.meters', rate: 'bill.rate', amount: 'bill.amount' };
const NUM_COL = new Set(['meters', 'rate', 'amount']);
const ORDER_KEY = 'gt-list-cols-5'; // -3: orders saved before his default layout of 22 Dec are dropped

function loadListOrder() {
  try {
    return cleanOrder(JSON.parse(localStorage.getItem(ORDER_KEY)));
  } catch (e) {
    return LIST_COLS;
  }
}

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
      return r.bill ? <b>{r.bill.no}</b> : '';
    case 'billDate':
      return r.bill && r.bill.date ? dmy(r.bill.date) : '';
    default:
      return r[k];
  }
}

function ChallanList({ list }) {
  const [sort, setSort] = useState({ key: null, dir: 'asc' });
  const [cell, setCell] = useState(null); // { r, c } of the marked cell; c 0 is the tick box
  const [order, setOrder] = useState(loadListOrder);
  const [drag, setDrag] = useState(null); // { from, over } while a column is being moved
  const box = useRef();
  const dragged = useRef(false);
  const base = useMemo(() => listRows(list, parties.value), [list, parties.value]);
  const marks = review.value;
  const rows = useMemo(() => sortRows(withMissing(base, marks.missing), sort.key, sort.dir), [base, marks.missing, sort]);
  const tot = listTotals(rows);
  const [adding, setAdding] = useState(false);
  const checks = marks.checks || {};
  const red = marks.red || {};
  const cols = order;
  const open = (id) => go('challans/' + encodeURIComponent(id));
  const mark = cell && cell.r < rows.length ? cell : null;
  const real = rows.filter((r) => !r.missing);
  const done = real.filter((r) => checks[r.key]).length;

  const toggle = (kind, key, now) => setReviewMark(kind, key, !now).catch(() => say(t('saveFailed'), 'bad'));
  const toggleCheck = (r) => toggle('checks', r.key, checks[r.key]);
  const toggleRed = (r, k) => toggle('red', r.key + '~' + k, red[r.key + '~' + k]);

  async function removeMissing(r) {
    if (!(await confirmBox(t('cl.removeMissingAsk', { no: r.no }), t('cl.removeMissing')))) return;
    setMissing(r.mkey, false).catch(() => say(t('saveFailed'), 'bad'));
  }

  const sortBy = (k) => {
    if (dragged.current) return;
    setSort((s) => (s.key === k ? { key: k, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: 'asc' }));
  };

  useEffect(() => {
    try {
      if (order.join() === LIST_COLS.join()) localStorage.removeItem(ORDER_KEY);
      else localStorage.setItem(ORDER_KEY, JSON.stringify(order));
    } catch (e) {
      /* ignore */
    }
  }, [order]);

  // Moving a column: hold its ⠿ and drag it onto another heading (finger or mouse).
  const dragging = !!drag;
  useEffect(() => {
    if (!dragging) return;
    const colAt = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const th = el && el.closest && el.closest('th[data-col]');
      return th ? th.getAttribute('data-col') : null;
    };
    const move = (e) => {
      const over = colAt(e);
      if (over) setDrag((d) => (d && d.over !== over ? { ...d, over } : d));
      const wrap = box.current;
      if (wrap) {
        const r = wrap.getBoundingClientRect();
        if (e.clientX > r.right - 40) wrap.scrollLeft += 20;
        else if (e.clientX < r.left + 40) wrap.scrollLeft -= 20;
      }
      e.preventDefault();
    };
    const up = () => {
      dragged.current = true;
      setTimeout(() => (dragged.current = false), 0);
      setDrag((d) => {
        if (d && d.over) setOrder((o) => moveCol(o, d.from, d.over));
        return null;
      });
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [dragging]);

  // Keep the marked cell in view as the arrow keys move it.
  useEffect(() => {
    if (!mark || !box.current) return;
    const td = box.current.querySelector(`[data-cell="${mark.r}-${mark.c}"]`);
    if (td && td.scrollIntoView) td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [mark && mark.r, mark && mark.c]);

  function onKey(e) {
    if (e.key === 'Enter' && mark) {
      e.preventDefault();
      if (!rows[mark.r].missing) open(rows[mark.r].id);
      return;
    }
    if ((e.key === ' ' || e.key === 'Spacebar') && mark) {
      e.preventDefault();
      const r = rows[mark.r];
      if (r.missing) return;
      if (isCheckCol(cols[mark.c])) toggleCheck(r);
      else toggleRed(r, cols[mark.c]);
      return;
    }
    if (e.key === 'Escape') return setCell(null);
    const next = moveCell(mark, e.key, rows.length, cols.length);
    if (next) {
      e.preventDefault();
      setCell(next);
    }
  }

  return (
    <>
      <p class="tbl-help">
        <button type="button" class="btn" onClick={() => setAdding(true)}>
          + {t('cl.addMissing')}
        </button>{' '}
        {t('cl.help')}{' '}
        {order.join() !== LIST_COLS.join() ? (
          <button type="button" class="btn ghost" onClick={() => setOrder(LIST_COLS)}>
            {t('tbl.resetCols')}
          </button>
        ) : null}
      </p>
      <div class="card table-wrap ch-list" ref={box} tabIndex={0} onKeyDown={onKey}>
        <table>
          <thead>
            <tr>
              {order.map((k) => {
                const on = sort.key === k;
                const isCheck = isCheckCol(k);
                return (
                  <th
                    data-col={k}
                    title={isCheck ? t('cl.checked', { n: done, of: real.length }) : undefined}
                    class={(isCheck ? 'c-check ' : '') + (NUM_COL.has(k) ? 'num ' : '') + (isCheck ? '' : 'sortable') + (on ? ' sorted' : '') + (drag && drag.from === k ? ' dragging' : '') + (drag && drag.over === k && drag.from !== k ? ' drop-here' : '')}
                    aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    onClick={() => !isCheck && sortBy(k)}
                  >
                    <span
                      class="grip"
                      title={t('cl.drag')}
                      onPointerDown={(e) => {
                        if (e.button > 0) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setDrag({ from: k, over: k });
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      ⠿
                    </span>{' '}
                    {isCheck ? (
                      <>
                        ✓ {done}/{real.length}
                      </>
                    ) : (
                      <>
                        {t(COL_HEAD[k])}
                        <span class="arrow">{on ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ' ↕'}</span>
                      </>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => {
              const ok = !!checks[r.key];
              const at = (ci) => (mark && mark.r === ri && mark.c === ci ? ' marked' : '');
              if (r.missing)
                return (
                  <tr class="first missing-row">
                    {order.map((k, ci) => (
                      <td data-cell={ri + '-' + ci} class={at(ci).trim()} onClick={() => setCell({ r: ri, c: ci })}>
                        {k === 'no' ? (
                          <b>{r.no}</b>
                        ) : k === 'party' ? (
                          <>
                            <span class="tag bad">{t('cl.missing')}</span>{' '}
                            <button type="button" class="link-btn" onClick={(e) => (e.stopPropagation(), removeMissing(r))}>
                              {t('cl.removeMissing')}
                            </button>
                          </>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                );
              return (
                <tr class={(r.first ? 'first' : '') + (ok ? ' checked' : '')} onDblClick={() => open(r.id)}>
                  {order.map((k, ci) => {
                    if (isCheckCol(k))
                      return (
                        <td data-cell={ri + '-' + ci} class={'c-check' + at(ci)} onClick={() => setCell({ r: ri, c: ci })}>
                          <input type="checkbox" tabIndex={-1} checked={ok} aria-label={t('cl.check')} onClick={(e) => e.stopPropagation()} onChange={() => (setCell({ r: ri, c: ci }), toggleCheck(r))} />
                        </td>
                      );
                    return (
                      <td
                        data-cell={ri + '-' + ci}
                        class={(NUM_COL.has(k) ? 'num' : '') + (k === 'party' ? ' c-party' : '') + (red[r.key + '~' + k] ? ' wrong' : '') + at(ci)}
                        onClick={() => setCell({ r: ri, c: ci })}
                      >
                        {cellOf(r, k)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              {order.map((k, i) => (
                <td class={NUM_COL.has(k) ? 'num' : ''}>
                  {k === 'meters' ? <b>{meters(tot.meters)}</b> : k === 'amount' ? <b>{inr(tot.amount)}</b> : i === 0 ? <b>{t('ch.total')}</b> : null}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      {adding ? <MissingForm onClose={() => setAdding(false)} /> : null}
    </>
  );
}

// Adds a blank red line for a challan no. missing from the book (a review mark, not a challan).
function MissingForm({ onClose }) {
  const all = challans.value;
  const years = useMemo(() => {
    const ys = new Set(all.map((c) => fyOf(c.date)).filter(Boolean));
    ys.add(fyOf(todayIST()));
    return [...ys].sort().reverse();
  }, [all]);
  const [no, setNo] = useState('');
  const [fy, setFy] = useState(fyOf(todayIST()));
  const [err, setErr] = useState('');

  function save() {
    const n = String(no).trim();
    if (!/^\d+$/.test(n)) return setErr(t('cl.missingNeedNo'));
    if (all.some((c) => fyOf(c.date) === fy && noKey(c.no) === noKey(n))) return setErr(t('cl.missingThere', { no: n }));
    setMissing(missingKey(fy, n), { no: n, fy }).catch(() => say(t('saveFailed'), 'bad'));
    say(t('cl.missingAdded', { no: n }));
    onClose();
  }

  return (
    <Sheet title={t('cl.addMissing')} onClose={onClose}>
      <div class="grid3">
        <Field label={t('tbl.no')} error={err}>
          <input inputmode="numeric" value={no} onInput={(e) => (setNo(e.target.value), setErr(''))} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </Field>
        <Field label={t('cl.year')}>
          <select value={fy} onChange={(e) => setFy(e.target.value)}>
            {years.map((y) => (
              <option value={y}>20{y}</option>
            ))}
          </select>
        </Field>
      </div>
      <div class="form-foot">
        <span class="grow" />
        <button class="btn primary" onClick={save}>
          {t('cl.addMissing')}
        </button>
      </div>
    </Sheet>
  );
}

export function Challans() {
  const [q, setQ] = useState('');
  const [show, setShow] = useState('all');
  const [max, setMax] = useState(300);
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
        <>
          <ChallanList list={list.slice(0, max)} />
          <More n={list.length - max} onClick={() => setMax(max + 300)} />
        </>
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
