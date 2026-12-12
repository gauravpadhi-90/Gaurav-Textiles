import { useState } from 'preact/hooks';
import { t, lang, setLang, LANGS } from '../i18n.js';
import { settings, db, user, saveSettings, signOut, isTrial, backup } from '../store/index.js';
import { todayIST } from '../lib/dates.js';
import { say, Field, PageHead, Seg, download } from './common.jsx';
import { InstallCard } from './Install.jsx';

export function More() {
  return (
    <section class="page">
      <PageHead title={t('more.title')} />
      <div class="two-col">
        <div>
          <div class="card pad">
            <h2 class="section-title">{t('more.lang')}</h2>
            <Seg value={lang.value} onChange={setLang} options={LANGS.map((l) => ({ id: l.id, label: l.name }))} />
          </div>
          <InstallCard />
          <SettingsCard />
          <div class="card pad">
            <h2 class="section-title">{t('more.account')}</h2>
            <p>{isTrial() ? t('more.trial') : user.value && user.value.email}</p>
            <div class="row">
              <button class="btn" onClick={() => download(`gaurav-textile-backup-${todayIST()}.json`, backup(), 'application/json')}>
                ↓ {t('more.export')}
              </button>
              {!isTrial() ? (
                <button class="btn ghost" onClick={signOut}>
                  {t('more.signOut')}
                </button>
              ) : null}
            </div>
          </div>
        </div>
        <History />
      </div>
    </section>
  );
}

function SettingsCard() {
  const s = settings.value;
  const [form, setForm] = useState({ gst: String(s.gst), hsn: s.hsn, qualities: [...(s.qualities || [])] });
  const [newQ, setNewQ] = useState('');
  const [errors, setErrors] = useState({});
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  async function save(e) {
    e.preventDefault();
    const qs = newQ.trim() ? [...form.qualities, newQ] : form.qualities;
    try {
      const res = await saveSettings({ ...form, qualities: qs });
      setErrors(res.errors || {});
      if (res.ok) {
        setNewQ('');
        set('qualities', qs.map((q) => q.trim().toUpperCase()).filter(Boolean));
        say(t('more.saved'));
      }
    } catch (x) {
      say(t('saveFailed'), 'bad');
    }
  }
  return (
    <form class="card pad" onSubmit={save}>
      <h2 class="section-title">{t('more.settings')}</h2>
      <div class="grid2">
        <Field label={t('more.gst')} error={errors.gst}>
          <input inputmode="decimal" value={form.gst} onInput={(e) => set('gst', e.target.value)} />
        </Field>
        <Field label={t('more.hsn')} error={errors.hsn}>
          <input inputmode="numeric" value={form.hsn} onInput={(e) => set('hsn', e.target.value)} />
        </Field>
      </div>
      <span class="label">{t('more.qualities')}</span>
      <div class="pills">
        {form.qualities.map((q) => (
          <span class="pill">
            {q}
            <button type="button" aria-label="✕" onClick={() => set('qualities', form.qualities.filter((x) => x !== q))}>
              ✕
            </button>
          </span>
        ))}
      </div>
      <div class="row">
        <input class="grow" placeholder={t('more.addQuality')} value={newQ} onInput={(e) => setNewQ(e.target.value)} />
      </div>
      <div class="row end">
        <button class="btn primary">{t('more.save')}</button>
      </div>
    </form>
  );
}

function History() {
  const log = db.value.log;
  const when = (at) => {
    if (!at) return '';
    const d = new Date(at);
    return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  };
  return (
    <div class="card pad">
      <h2 class="section-title">{t('more.history')}</h2>
      <ul class="log">
        {log.slice(0, 100).map((l) => (
          <li>
            <small>{when(l.at)}</small>
            <span>
              <b>{(l.by || '').split('@')[0]}</b> {t('log.' + l.action)}: {l.what}
            </span>
          </li>
        ))}
        {!log.length ? <li class="muted">—</li> : null}
      </ul>
    </div>
  );
}
