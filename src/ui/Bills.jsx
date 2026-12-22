import { useState, useMemo } from 'preact/hooks';
import { t } from '../i18n.js';
import { toMake, made, markBillMade, undoBill, assignBill, db, settings, items } from '../store/index.js';
import { billFor } from '../lib/bills.js';
import { live } from '../lib/challans.js';
import { findParty, nameKey } from '../lib/parties.js';
import { PickSelect } from './QualitySelect.jsx';
import { nice, dmy, todayIST } from '../lib/dates.js';
import { inr, meters } from '../lib/money.js';
import { route, go, say, confirmBox, Sheet, Field, Empty, PageHead, Seg, More } from './common.jsx';

export function Bills() {
  const id = route.value.id;
  const tab = id === 'made' ? 'made' : id === 'make' ? 'make' : 'assign';
  const [marking, setMarking] = useState(null);
  return (
    <section class="page">
      <PageHead title={t('bill.title')} />
      <Seg
        value={tab}
        onChange={(v) => go(v === 'assign' ? 'bills' : 'bills/' + v)}
        options={[
          { id: 'assign', label: t('bill.assign') },
          { id: 'make', label: t('bill.toMake'), count: toMake.value.length },
          { id: 'made', label: t('bill.made') },
        ]}
      />
      {tab === 'assign' ? <AssignBill /> : tab === 'make' ? <ToMake onMark={setMarking} /> : <Made />}
      {marking ? <MarkSheet bill={marking} onClose={() => setMarking(null)} /> : null}
    </section>
  );
}

// Type the bill no. and date, pick the party, tick that party's challans, save.
function AssignBill() {
  const [no, setNo] = useState('');
  const [date, setDate] = useState(todayIST());
  const [party, setParty] = useState('');
  const [picked, setPicked] = useState([]);
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);

  const open = live(db.value.challans).filter((c) => !c.bill);
  const partyNames = useMemo(() => {
    const names = [];
    for (const c of open) if (!names.some((n) => nameKey(n) === nameKey(c.party))) names.push(c.party);
    return names.sort((a, b) => a.localeCompare(b));
  }, [db.value.challans]);
  const list = open
    .filter((c) => party && nameKey(c.party) === nameKey(party))
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : String(a.no).localeCompare(String(b.no), 'en', { numeric: true })));
  const chosen = list.filter((c) => picked.includes(c.id));
  const partyRec = findParty(db.value.parties, party);
  const bill = chosen.length ? billFor(chosen, partyRec, settings.value, items.value) : null;
  const m = chosen.reduce((s, c) => s + (c.lots || []).reduce((x, l) => x + Number(l.meters || 0), 0), 0);

  const pickParty = (v) => {
    setParty(v);
    setPicked([]);
    setErr((e) => ({ ...e, party: undefined, challans: undefined }));
  };
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const all = list.length && chosen.length === list.length;

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await assignBill({ no, date, party, challanIds: chosen.map((c) => c.id), amount: bill && !bill.missingRate ? bill.total : null });
      if (!res.ok) setErr(res.errors);
      else {
        say(t('bill.assigned', { no: no.trim(), n: chosen.length }));
        setNo('');
        setPicked([]);
        setErr({});
      }
    } catch (x) {
      say(t('saveFailed'), 'bad');
    }
    setBusy(false);
  }

  return (
    <form class="card assign" onSubmit={save}>
      <div class="grid3">
        <Field label={t('bill.invoiceNo')} error={err.no}>
          <input value={no} onInput={(e) => setNo(e.target.value)} placeholder="Fy26-27/83" />
        </Field>
        <Field label={t('bill.invoiceDate')} error={err.date}>
          <input type="date" value={date} onInput={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t('ch.party')} error={err.party}>
          <PickSelect list={partyNames} placeholder={t('ch.pickParty')} value={party} onPick={pickParty} />
        </Field>
      </div>
      {party ? (
        list.length ? (
          <>
            <div class="row assign-head">
              <b class="grow">{t('bill.pickChallans')}</b>
              <button type="button" class="btn ghost" onClick={() => setPicked(all ? [] : list.map((c) => c.id))}>
                {all ? t('bill.none2') : t('bill.all')}
              </button>
            </div>
            <div class="assign-list">
              {list.map((c) => {
                const cm = (c.lots || []).reduce((x, l) => x + Number(l.meters || 0), 0);
                const qs = [...new Set((c.lots || []).map((l) => l.quality))].join(', ');
                return (
                  <label class={'assign-row' + (picked.includes(c.id) ? ' on' : '')}>
                    <input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} />
                    <span class="grow">
                      <b>#{c.no}</b> · {nice(c.date)}
                      <small>
                        {t('ch.lotsCount', { n: (c.lots || []).length })} · {qs}
                      </small>
                    </span>
                    <span class="right">{meters(cm)} m</span>
                  </label>
                );
              })}
            </div>
          </>
        ) : (
          <Empty>{t('bill.noOpen')}</Empty>
        )
      ) : null}
      {err.challans ? <div class="err">{t(err.challans)}</div> : null}
      {bill ? (
        bill.missingRate ? (
          <div class="banner warn">
            {t('bill.missingRate')}: {bill.missing.join(', ')}
          </div>
        ) : null
      ) : null}
      <div class="form-foot">
        <span class="total">
          {t('bill.chosen', { n: chosen.length })} <b>{meters(Math.round(m * 100) / 100)} m</b>
          {bill && !bill.missingRate ? <> · <b>{inr(bill.total, { decimals: 0 })}</b></> : null}
        </span>
        <span class="grow" />
        <button class="btn primary" disabled={busy}>
          {busy ? t('saving') : t('bill.assignSave')}
        </button>
      </div>
    </form>
  );
}

function ToMake({ onMark }) {
  const list = toMake.value;
  if (!list.length) return <Empty>{t('bill.none')}</Empty>;
  return (
    <>
      <p class="note">{t('bill.auto')}</p>
      <div class="bills">
        {list.map((b) => (
          <BillCard bill={b} onMark={onMark} />
        ))}
      </div>
    </>
  );
}

function BillCard({ bill: b, onMark }) {
  const [open, setOpen] = useState(false);
  return (
    <article class={'card bill' + (b.missingRate ? ' blocked' : '')}>
      <button class="bill-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span class="grow">
          <b>{b.party}</b>
          <small>
            {nice(b.date)} · {b.challans.map((c) => '#' + c.no).join(', ')} · {b.lines.length} {t('bill.lines')} · {meters(b.meters)}
          </small>
        </span>
        <span class="right">
          <b class="amount">{b.missingRate ? '—' : inr(b.total, { decimals: 0 })}</b>
          <span class="chev">{open ? '▴' : '▾'}</span>
        </span>
      </button>
      {b.missingRate ? (
        <div class="banner warn">
          {t('bill.missingRate')}:{' '}
          {b.missing.map((item) => (
            <a class="pill" href={'#/parties/' + encodeURIComponent(b.partyRec ? b.partyRec.id : 'new:' + b.party) + '/' + encodeURIComponent(item)}>
              + {item}
            </a>
          ))}
        </div>
      ) : null}
      {open ? <BillLines bill={b} /> : null}
      {!b.missingRate ? (
        <div class="row end">
          <button class="btn" onClick={() => onMark(b)}>
            {t('bill.markMade')}
          </button>
        </div>
      ) : null}
    </article>
  );
}

// Laid out like the Vyapar invoice, so it can be checked against the printed bill.
function BillLines({ bill: b }) {
  return (
    <div class="table-wrap">
      <table class="lines">
        <thead>
          <tr>
            <th>{t('bill.item')}</th>
            <th>HSN</th>
            <th>P CH</th>
            <th>LOT</th>
            <th>{t('bill.chNo')}</th>
            <th>CH Date</th>
            <th class="num">{t('bill.qty')}</th>
            <th class="num">{t('bill.rate')}</th>
            <th class="num">{t('bill.amount')}</th>
          </tr>
        </thead>
        <tbody>
          {b.lines.map((l) => (
            <tr>
              <td>{l.item}</td>
              <td>{l.hsn}</td>
              <td>{l.pch}</td>
              <td>{l.lot}</td>
              <td>{l.ch}</td>
              <td>{dmy(l.chDate)}</td>
              <td class="num">
                {meters(l.meters)} {l.unit === 'pcs' ? 'pcs' : 'm'}
              </td>
              <td class="num">{l.rate == null ? '—' : l.rate.toFixed(2)}</td>
              <td class="num">{l.rate == null ? '—' : inr(l.amount, { sign: false })}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!b.missingRate ? (
        <dl class="sums">
          <dt>{t('bill.taxable')}</dt>
          <dd>{inr(b.taxable)}</dd>
          {b.gstParts.map((p) =>
            b.interState ? (
              <>
                <dt>
                  {t('bill.igst')} {p.gst}%
                </dt>
                <dd>{inr(p.igst)}</dd>
              </>
            ) : (
              <>
                <dt>
                  {t('bill.cgst')} {p.gst / 2}%
                </dt>
                <dd>{inr(p.cgst)}</dd>
                <dt>
                  {t('bill.sgst')} {p.gst / 2}%
                </dt>
                <dd>{inr(p.sgst)}</dd>
              </>
            ),
          )}
          <dt>{t('bill.roundOff')}</dt>
          <dd>{inr(b.roundOff)}</dd>
          <dt class="big">{t('bill.total')}</dt>
          <dd class="big">{inr(b.total)}</dd>
        </dl>
      ) : null}
    </div>
  );
}

function MarkSheet({ bill, onClose }) {
  const [no, setNo] = useState('');
  const [date, setDate] = useState(todayIST());
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await markBillMade(bill, no, date);
      say(t('bill.marked'));
      onClose();
    } catch (x) {
      if (x.message === 'no') setErr({ no: 'bill.invoiceNo' });
      else if (x.message === 'date') setErr({ date: 'err.date' });
      else say(t('saveFailed'), 'bad');
    }
    setBusy(false);
  }
  return (
    <Sheet title={t('bill.markMade')} onClose={onClose}>
      <p>
        <b>{bill.party}</b> · {nice(bill.date)} · {inr(bill.total)}
      </p>
      <form onSubmit={save}>
        <Field label={t('bill.invoiceNo')} error={err.no}>
          <input value={no} onInput={(e) => setNo(e.target.value)} placeholder="Fy26-27/83" />
        </Field>
        <Field label={t('bill.invoiceDate')} error={err.date}>
          <input type="date" value={date} onInput={(e) => setDate(e.target.value)} />
        </Field>
        <div class="row end">
          <button type="button" class="btn ghost" onClick={onClose}>
            {t('cancel')}
          </button>
          <button class="btn primary" disabled={busy}>
            {busy ? t('saving') : t('bill.mark')}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

function Made() {
  const list = made.value;
  const [max, setMax] = useState(300);
  if (!list.length) return <Empty>{t('bill.noneMade')}</Empty>;
  async function undo(b) {
    if (!(await confirmBox(t('bill.undoAsk', { no: b.no }), t('bill.undo')))) return;
    try {
      await undoBill(b);
      say(t('bill.undone'));
    } catch (e) {
      say(t('saveFailed'), 'bad');
    }
  }
  return (
    <div class="card list">
      {list.slice(0, max).map((b) => (
        <div class="row-item">
          <span class="chip no">{b.no}</span>
          <span class="grow">
            <b>{b.party}</b>
            <small>
              {nice(b.date)} · {b.challans.map((c) => '#' + c.no).join(', ')} · {meters(b.meters)} m
            </small>
          </span>
          <span class="right">
            <b>{b.amount != null ? inr(b.amount, { decimals: 0 }) : ''}</b>
            <button class="link-btn" onClick={() => undo(b)}>
              {t('bill.undo')}
            </button>
          </span>
        </div>
      ))}
      <More n={list.length - max} onClick={() => setMax(max + 300)} />
    </div>
  );
}
