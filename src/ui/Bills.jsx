import { useState } from 'preact/hooks';
import { t } from '../i18n.js';
import { toMake, made, markBillMade, undoBill } from '../store/index.js';
import { nice, dmy, todayIST } from '../lib/dates.js';
import { inr, meters } from '../lib/money.js';
import { route, go, say, confirmBox, Sheet, Field, Empty, PageHead, Seg } from './common.jsx';

export function Bills() {
  const tab = route.value.id === 'made' ? 'made' : 'make';
  const [marking, setMarking] = useState(null);
  return (
    <section class="page">
      <PageHead title={t('bill.title')} />
      <Seg
        value={tab}
        onChange={(v) => go(v === 'made' ? 'bills/made' : 'bills')}
        options={[
          { id: 'make', label: t('bill.toMake'), count: toMake.value.length },
          { id: 'made', label: t('bill.made') },
        ]}
      />
      {tab === 'make' ? <ToMake onMark={setMarking} /> : <Made />}
      {marking ? <MarkSheet bill={marking} onClose={() => setMarking(null)} /> : null}
    </section>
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
      {list.slice(0, 300).map((b) => (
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
    </div>
  );
}
