import { useState, useEffect, useRef } from 'preact/hooks';
import { t } from '../i18n.js';
import { parties, db, items, groups, saveParty, removeRate } from '../store/index.js';
import { partiesIn } from '../lib/challans.js';
import { findParty, rateLists, rateRecord, stateOf, HOME_STATE, nameKey } from '../lib/parties.js';
import { findItem, unitLabel } from '../lib/items.js';
import { todayIST, nice } from '../lib/dates.js';
import { route, go, say, confirmBox, Sheet, Field, Empty, PageHead } from './common.jsx';

const NO_GROUP = '';

export function Parties() {
  const list = parties.value;
  const { id } = route.value;
  const [groupPick, setGroupPick] = useState('*');
  const [q, setQ] = useState('');
  const loose = partiesIn(db.value.challans).filter((n) => !findParty(list, n));
  const today = todayIST();
  let editing = null;
  let newName = '';
  const isNew = id === 'new' || id.startsWith('new:');
  if (isNew) newName = id.slice(4);
  else if (id) editing = list.find((p) => p.id === id) || null;

  // Parties shown under their group; firms with no group come last.
  const gs = groups.value;
  const words = q.trim().toLowerCase();
  const shown = list
    .filter((p) => groupPick === '*' || nameKey(p.group || '') === nameKey(groupPick))
    .filter((p) => !words || p.name.toLowerCase().includes(words) || (p.gstin || '').toLowerCase().includes(words));
  const sections = [...gs, NO_GROUP]
    .map((g) => ({ g, ps: shown.filter((p) => nameKey(p.group || '') === nameKey(g)) }))
    .filter((s) => s.ps.length);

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
      <div class="toolbar">
        <input class="search" type="search" placeholder={t('pt.search')} value={q} onInput={(e) => setQ(e.target.value)} />
      </div>
      {gs.length ? (
        <div class="pills" role="group" aria-label={t('pt.group')}>
          <button class={'pill' + (groupPick === '*' ? ' on' : '')} onClick={() => setGroupPick('*')}>
            {t('pt.allGroups')}
          </button>
          {gs.map((g) => (
            <button class={'pill' + (groupPick === g ? ' on' : '')} onClick={() => setGroupPick(g)}>
              {g}
            </button>
          ))}
        </div>
      ) : null}
      {sections.map(({ g, ps }) => (
        <>
          {gs.length ? (
            <h2 class="section-title">
              {g || t('pt.noGroup')} <small>· {t('pt.firms', { n: ps.length })}</small>
            </h2>
          ) : null}
          <div class="card list">
            {ps.map((p) => {
              const lists = rateLists(p);
              const withRate = Object.keys(lists).filter((k) => rateRecord(p, k, today)).length;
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
                    {withRate ? <small>{t('pt.itemsWithRate', { n: withRate })}</small> : <span class="tag wait">{t('pt.noRate')}</span>}
                  </span>
                </a>
              );
            })}
          </div>
        </>
      ))}
      {!list.length ? (
        <div class="card list">
          <Empty>{t('pt.none')}</Empty>
        </div>
      ) : null}
      {id && (editing || isNew) ? <PartyForm editing={editing} name={newName} onClose={() => go('parties')} /> : null}
    </section>
  );
}

function PartyForm({ editing, name, onClose }) {
  const want = route.value.extra ? decodeURIComponent(route.value.extra) : '';
  const [form, setForm] = useState({
    name: editing ? editing.name : name || '',
    gstin: editing ? editing.gstin || '' : '',
    address: editing ? editing.address || '' : '',
    group: editing ? editing.group || '' : '',
    newRate: '',
    newRateFrom: todayIST(),
    newRateItem: want || '',
  });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const today = todayIST();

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

  // Rate history per item: every rate with the date it counts from, and when and by whom it was set.
  const lists = editing ? rateLists(editing) : {};
  const keys = Object.keys(lists).sort();
  const unitOf = (k) => unitLabel((findItem(items.value, k) || {}).unit);

  return (
    <Sheet title={editing ? t('pt.edit') : t('pt.add')} onClose={onClose} wide>
      <form onSubmit={save}>
        <div class="grid2">
          <Field label={t('pt.name')} error={errors.name}>
            <input value={form.name} onInput={(e) => set('name', e.target.value)} />
          </Field>
          <Field label={t('pt.group')} hint={t('pt.groupHint')}>
            <GroupSelect value={form.group} onPick={(g) => set('group', g)} />
          </Field>
          <Field label={t('pt.gstin')} error={errors.gstin}>
            <input value={form.gstin} onInput={(e) => set('gstin', e.target.value.toUpperCase())} maxLength={15} autocapitalize="characters" />
          </Field>
          <Field label={t('pt.address')}>
            <input value={form.address} onInput={(e) => set('address', e.target.value)} />
          </Field>
        </div>

        <h3 class="sub">{t('pt.rates')}</h3>
        {keys.length ? (
          <div class="card list tight">
            {keys.map((k) => {
              const now = rateRecord(editing, k, today);
              return (
                <div class="rate-item">
                  <div class="rate-head">
                    <b>{k.toUpperCase()}</b>
                    {now ? (
                      <span class="tag ok">
                        {t('pt.today')}: ₹ {Number(now.rate).toFixed(2)}/{unitOf(k)}
                      </span>
                    ) : (
                      <span class="tag wait">{t('pt.notYet')}</span>
                    )}
                  </div>
                  {[...lists[k]].reverse().map((r) => (
                    <div class="row-item">
                      <span class="grow">
                        <b>
                          ₹ {Number(r.rate).toFixed(2)}/{unitOf(k)}
                        </b>
                        <small>
                          {t('pt.fromDate', { date: nice(r.from) })}
                          {r.at ? ' · ' + t('pt.setOn', { date: nice(new Date(r.at + 19800000).toISOString().slice(0, 10)), by: r.by || '—' }) : ''}
                        </small>
                      </span>
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label={t('pt.removeRate')}
                        title={t('pt.removeRate')}
                        onClick={async () => {
                          if (!(await confirmBox(t('pt.removeAsk'), t('pt.removeRate')))) return;
                          await removeRate(editing, k, r.from);
                          onClose();
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        ) : (
          <p class="note">{t('pt.noRatesYet')}</p>
        )}
        <div class="grid3">
          <Field label={t('pt.rateItem')} error={errors.newRateItem}>
            <select value={form.newRateItem} onChange={(e) => set('newRateItem', e.target.value)}>
              <option value="">{t('pt.pickItem')}</option>
              {items.value.map((i) => (
                <option value={i.name}>{i.name}</option>
              ))}
            </select>
          </Field>
          <Field label={t('pt.addRate') + ' (₹)'} error={errors.newRate}>
            <input inputmode="decimal" placeholder="1.60" value={form.newRate} onInput={(e) => set('newRate', e.target.value)} />
          </Field>
          <Field label={t('pt.rateFrom')} error={errors.newRateFrom}>
            <input type="date" value={form.newRateFrom} onInput={(e) => set('newRateFrom', e.target.value)} />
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

// Group: a dropdown of the groups in use (A to Z), so one group is never spelt two ways.
// "+ New group" at the bottom lets him type a new name; it then shows in the list.
function GroupSelect({ value, onPick }) {
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const box = useRef();
  const byName = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });
  const list = [...groups.value].sort(byName);
  const v = value || '';
  const names = v && !list.some((g) => nameKey(g) === nameKey(v)) ? [...list, v].sort(byName) : list;

  // A tap outside closes the list.
  useEffect(() => {
    if (!open) return;
    const away = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const choose = (g) => {
    onPick(g);
    setOpen(false);
  };
  function add() {
    const n = text.replace(/\s+/g, ' ').trim();
    if (!n) return setTyping(false);
    const same = list.find((g) => nameKey(g) === nameKey(n)); // already there: use its spelling
    onPick(same || n);
    setText('');
    setTyping(false);
  }

  if (typing)
    return (
      <div class="row">
        <input
          value={text}
          placeholder={t('pt.newGroupName')}
          onInput={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          autoFocus
        />
        <button type="button" class="btn primary" onClick={add}>
          {t('pt.addGroup')}
        </button>
        <button type="button" class="btn ghost" onClick={() => setTyping(false)}>
          {t('cancel')}
        </button>
      </div>
    );
  return (
    <div class="dd" ref={box}>
      <button type="button" class={'dd-btn' + (open ? ' open' : '')} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class={v ? '' : 'muted'}>{v || t('pt.noGroup')}</span>
        <span class="dd-arrow">▾</span>
      </button>
      {open ? (
        <div class="dd-list" role="listbox">
          <button type="button" role="option" class={'dd-item' + (!v ? ' on' : '')} onClick={() => choose('')}>
            {t('pt.noGroup')}
          </button>
          {names.map((g) => (
            <button type="button" role="option" class={'dd-item' + (nameKey(g) === nameKey(v) ? ' on' : '')} onClick={() => choose(g)}>
              {g}
            </button>
          ))}
          <button
            type="button"
            class="dd-item dd-new"
            onClick={() => {
              setOpen(false);
              setTyping(true);
            }}
          >
            + {t('pt.newGroup')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
