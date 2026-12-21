// Many new challans at once, typed as a table: one row per lot.
// Rows with the same challan no. are saved as one challan. What is typed stays on this
// device until it is saved, so closing the table loses nothing.
import { useState, useMemo, useEffect, useRef } from 'preact/hooks';
import { t } from '../i18n.js';
import { parties, saveChallanTable, nextChallanNo, db } from '../store/index.js';
import { blankRow, rowIsEmpty, noKey, cleanNo, partiesIn } from '../lib/challans.js';
import { findParty, rateOn } from '../lib/parties.js';
import { todayIST } from '../lib/dates.js';
import { meters, cleanMeters } from '../lib/money.js';
import { say, confirmBox, Sheet } from './common.jsx';
import { remember, lastUsed } from './lastChallan.js';
import { QualitySelect, PickSelect } from './QualitySelect.jsx';

const DRAFT = 'gt-challan-table';
const COLS = ['no', 'date', 'party', 'lot', 'pch', 'quality', 'meters'];
const LOT_COL = COLS.indexOf('lot');
// Columns he can drag to a new place (# and ✕ stay put). The order is kept on this device.
const ORDER_KEY = 'gt-challan-cols';
const MOVABLE = ['no', 'date', 'party', 'lot', 'pch', 'quality', 'meters', 'rate'];
const HEAD = { no: 'tbl.no', date: 'ch.date', party: 'ch.party', lot: 'ch.lot', pch: 'tbl.pch', quality: 'ch.quality', meters: 'ch.meters', rate: 'tbl.rate' };

function loadOrder() {
  try {
    const o = JSON.parse(localStorage.getItem(ORDER_KEY));
    if (Array.isArray(o) && o.length === MOVABLE.length && MOVABLE.every((k) => o.includes(k))) return o;
  } catch (e) {
    /* ignore */
  }
  return MOVABLE;
}
function saveOrder(o) {
  try {
    if (o.join() === MOVABLE.join()) localStorage.removeItem(ORDER_KEY);
    else localStorage.setItem(ORDER_KEY, JSON.stringify(o));
  } catch (e) {
    /* ignore */
  }
}
// Moves column `from` to where column `to` is now.
export function moveCol(order, from, to) {
  if (from === to || !order.includes(from) || !order.includes(to)) return order;
  const o = order.filter((k) => k !== from);
  const at = order.indexOf(to) > order.indexOf(from) ? o.indexOf(to) + 1 : o.indexOf(to);
  o.splice(at, 0, from);
  return o;
}

function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT));
    if (Array.isArray(d) && d.length) return d.map((r) => ({ ...blankRow(), ...r }));
  } catch (e) {
    /* ignore */
  }
  return null;
}
function saveDraft(rows) {
  try {
    if (rows.every(rowIsEmpty)) localStorage.removeItem(DRAFT);
    else localStorage.setItem(DRAFT, JSON.stringify(rows));
  } catch (e) {
    /* ignore */
  }
}

function firstRow() {
  const last = lastUsed() || {};
  return blankRow({ no: nextChallanNo(), date: last.date || todayIST(), party: last.party || '', quality: last.quality || '' });
}

// The next challan no.: after the saved ones and after every no. already in the table.
function nextNo(rows) {
  let n = Number(nextChallanNo()) || 1;
  for (const r of rows) {
    const v = String(r.no || '').trim();
    if (/^\d+$/.test(v) && Number(v) >= n) n = Number(v) + 1;
  }
  return String(n);
}

export function ChallanTable({ onClose }) {
  const [rows, setRows] = useState(() => loadDraft() || [firstRow()]);
  const [order, setOrder] = useState(loadOrder);
  const [drag, setDrag] = useState(null); // { from, over } while a column is being dragged
  const [errors, setErrors] = useState({});
  const [warnings, setWarnings] = useState([]);
  const [busy, setBusy] = useState(false);
  const box = useRef();

  useEffect(() => saveDraft(rows), [rows]);
  useEffect(() => saveOrder(order), [order]);

  // Drag a column by its heading (finger or mouse); drop it on another heading.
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
      // Near the edge of the table, scroll it so far columns can be reached.
      const wrap = box.current;
      if (wrap) {
        const r = wrap.getBoundingClientRect();
        if (e.clientX > r.right - 40) wrap.scrollLeft += 20;
        else if (e.clientX < r.left + 40) wrap.scrollLeft -= 20;
      }
      e.preventDefault();
    };
    const up = () => {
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

  const partyNames = useMemo(() => {
    const names = parties.value.map((p) => p.name);
    for (const n of partiesIn(db.value.challans)) if (!names.includes(n)) names.push(n);
    return names.sort((a, b) => a.localeCompare(b));
  }, [parties.value, db.value.challans]);

  const filled = rows.filter((r) => !rowIsEmpty(r));
  const challanCount = new Set(filled.map((r) => noKey(cleanNo(r.no))).filter(Boolean)).size;
  const total = Math.round(filled.reduce((s, r) => s + (cleanMeters(r.meters) || 0), 0) * 100) / 100;

  const focusCell = (r, c) =>
    setTimeout(() => {
      const el = box.current && box.current.querySelector(`[data-cell="${r}-${c}"]`);
      if (el) el.focus();
    }, 0);

  const edit = (i, k, v) => {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
    if (errors[i] && errors[i][k]) setErrors((e) => ({ ...e, [i]: { ...e[i], [k]: undefined } }));
  };

  // A new lot of the same challan: copies the challan no., date, party and quality of the row above.
  function addLot() {
    setRows((rs) => {
      const last = rs[rs.length - 1] || firstRow();
      focusCell(rs.length, LOT_COL);
      return [...rs, blankRow(last)];
    });
  }
  // A new challan: the next no., same date, party and quality as the last row.
  function addChallan() {
    setRows((rs) => {
      const last = rs[rs.length - 1] || firstRow();
      focusCell(rs.length, LOT_COL);
      return [...rs, blankRow({ ...last, no: nextNo(rs) })];
    });
  }
  function removeRow(i) {
    setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : [firstRow()]));
    setErrors((e) => shift(e, (j) => (j === i ? -1 : j > i ? j - 1 : j)));
  }
  async function clearAll() {
    if (!(await confirmBox(t('tbl.clearAsk'), t('tbl.clear')))) return;
    setRows([firstRow()]);
    setErrors({});
    setWarnings([]);
  }

  // Enter moves to the next box; after the last box of the last row a new lot row starts.
  function onKey(e, r, c) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const typed = order.filter((k) => COLS.includes(k)); // boxes in the order he sees them
    const at = typed.indexOf(COLS[c]);
    if (at < typed.length - 1) return focusCell(r, COLS.indexOf(typed[at + 1]));
    if (r < rows.length - 1) return focusCell(r + 1, LOT_COL);
    addLot();
  }

  async function saveAll() {
    setBusy(true);
    try {
      const res = await saveChallanTable(rows, warnings.map((w) => w.lot));
      const savedSet = new Set(res.saved);
      if (res.saved.length) {
        const last = rows[res.saved[res.saved.length - 1]];
        remember({ date: last.date, party: last.party, lots: [{ quality: last.quality }] });
        say(t('tbl.saved', { n: res.count }));
      }
      const left = rows.filter((_, i) => !savedSet.has(i));
      // New row numbers for the rows that stay.
      const map = {};
      let k = 0;
      rows.forEach((_, i) => {
        if (!savedSet.has(i)) map[i] = k++;
      });
      setErrors(shift(res.errors, (i) => (i in map ? map[i] : -1)));
      setWarnings(res.warnings);
      if (left.every(rowIsEmpty) && !res.warnings.length && !Object.keys(res.errors).length) {
        saveDraft([]);
        setRows([firstRow()]);
        onClose();
        return;
      }
      setRows(left.length ? left : [firstRow()]);
      if (!res.saved.length && !res.warnings.length && !Object.keys(res.errors).length) say(t('err.lots'), 'bad');
    } catch (e) {
      say(t('saveFailed'), 'bad');
    } finally {
      setBusy(false);
    }
  }

  const problems = Object.entries(errors)
    .filter(([, f]) => f && Object.values(f).some(Boolean))
    .map(([i, f]) => ({ i: Number(i), key: Object.values(f).find(Boolean) }))
    .sort((a, b) => a.i - b.i);

  return (
    <Sheet title={t('tbl.title')} onClose={onClose} full>
      <p class="muted tbl-help">{t('tbl.help')}</p>
      <fieldset disabled={busy}>
        <div class="ctable-wrap" ref={box}>
          <table class="ctable">
            <thead>
              <tr>
                <th class="n">#</th>
                {order.map((k) => (
                  <th
                    data-col={k}
                    class={'c-' + k + ' movable' + (drag && drag.from === k ? ' dragging' : '') + (drag && drag.over === k && drag.from !== k ? ' drop-here' : '')}
                    title={t('tbl.dragCol')}
                    onPointerDown={(e) => {
                      if (e.button > 0) return;
                      e.preventDefault();
                      setDrag({ from: k, over: k });
                    }}
                  >
                    <span class="grip" aria-hidden="true">⠿</span> {t(HEAD[k])}
                  </th>
                ))}
                <th class="x" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const err = errors[i] || {};
                const startsChallan = i === 0 || noKey(cleanNo(r.no)) !== noKey(cleanNo(rows[i - 1].no));
                const cell = (k, c, props = {}) => (
                  <td class={'c-' + k + (err[k] ? ' bad' : '')} title={err[k] ? t(err[k]) : ''}>
                    <input data-cell={`${i}-${c}`} value={r[k]} onInput={(e) => edit(i, k, e.target.value)} onKeyDown={(e) => onKey(e, i, c)} autocomplete="off" {...props} />
                  </td>
                );
                return (
                  <tr class={startsChallan ? 'new-ch' : ''}>
                    <td class="n">{i + 1}</td>
                    {order.map((k) => {
                      if (k === 'no') return cell('no', 0, { inputmode: 'numeric' });
                      if (k === 'date') return cell('date', 1, { type: 'date' });
                      if (k === 'party')
                        return (
                          <td class={'c-party' + (err.party ? ' bad' : '')} title={err.party ? t(err.party) : ''}>
                            <PickSelect data-cell={`${i}-2`} list={partyNames} placeholder={t('ch.pickParty')} value={r.party} onPick={(v) => edit(i, 'party', v)} onKeyDown={(e) => onKey(e, i, 2)} />
                          </td>
                        );
                      if (k === 'lot') return cell('lot', 3, { inputmode: 'numeric' });
                      if (k === 'pch') return cell('pch', 4, { inputmode: 'numeric' });
                      if (k === 'meters') return cell('meters', 6, { inputmode: 'decimal' });
                      if (k === 'quality')
                        return (
                          <td class={'c-quality' + (err.quality ? ' bad' : '')} title={err.quality ? t(err.quality) : ''}>
                            <QualitySelect data-cell={`${i}-5`} party={r.party} value={r.quality} onPick={(q) => edit(i, 'quality', q)} onKeyDown={(e) => onKey(e, i, 5)} />
                          </td>
                        );
                      return (
                        <td class="c-rate">
                          <RateCell row={r} />
                        </td>
                      );
                    })}
                    <td class="x">
                      <button type="button" class="icon-btn" aria-label={t('tbl.removeRow')} title={t('tbl.removeRow')} onClick={() => removeRow(i)}>
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div class="row tbl-add">
          <button type="button" class="btn ghost" onClick={addLot}>
            {t('tbl.addLot')}
          </button>
          <button type="button" class="btn ghost" onClick={addChallan}>
            {t('tbl.addChallan')}
          </button>
          <span class="grow" />
          <button type="button" class="btn ghost" disabled={order.join() === MOVABLE.join()} onClick={() => setOrder(MOVABLE)}>
            {t('tbl.resetCols')}
          </button>
          <button type="button" class="btn ghost danger" onClick={clearAll}>
            {t('tbl.clear')}
          </button>
        </div>
      </fieldset>

      {problems.length ? (
        <div class="banner bad">
          <b>{t('tbl.fix')}</b>
          {problems.map((p) => (
            <div>
              {t('tbl.row', { n: p.i + 1 })}: {t(p.key)}
            </div>
          ))}
        </div>
      ) : null}
      {warnings.length ? (
        <div class="banner warn">
          {warnings.map((w) => (
            <div>{t(w.key, w)}</div>
          ))}
          <b>{t('tbl.tapAgain')}</b>
        </div>
      ) : null}

      <div class="form-foot">
        <span class="total">
          {t('tbl.summary', { c: challanCount })} <b>{meters(total)} m</b>
        </span>
        <span class="grow" />
        <button class="btn primary" disabled={busy} onClick={saveAll}>
          {busy ? t('saving') : t('tbl.saveAll')}
        </button>
      </div>
    </Sheet>
  );
}

// ✓ and the rate when the party has a rate for this quality on this date; ⚠ when it has none.
function RateCell({ row }) {
  if (rowIsEmpty(row) || !String(row.party || '').trim() || !String(row.quality || '').trim()) return null;
  const party = findParty(parties.value, row.party);
  if (!party)
    return (
      <span class="rate-warn" title={t('tbl.newParty')}>
        ⚠ {t('tbl.newPartyShort')}
      </span>
    );
  const rate = rateOn(party, row.quality, row.date);
  if (rate == null)
    return (
      <span class="rate-warn" title={t('tbl.noRate')}>
        ⚠ {t('tbl.noRateShort')}
      </span>
    );
  return <span class="rate-ok">✓ ₹{rate}</span>;
}

// Moves error row numbers: fn gives the new index, or -1 to drop the row.
function shift(errors, fn) {
  const out = {};
  for (const [i, v] of Object.entries(errors || {})) {
    const j = fn(Number(i));
    if (j >= 0 && v) out[j] = v;
  }
  return out;
}
