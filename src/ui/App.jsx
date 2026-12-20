import { useState } from 'preact/hooks';
import { t, lang } from '../i18n.js';
import { db, user, online, loadError, toMake, isTrial, signIn } from '../store/index.js';
import { route, go, Toast, Confirm, Field } from './common.jsx';
import { Home } from './Home.jsx';
import { Challans } from './Challans.jsx';
import { Bills } from './Bills.jsx';
import { Parties } from './Parties.jsx';
import { Items } from './Items.jsx';
import { Reports } from './Reports.jsx';
import { More } from './More.jsx';

const PAGES = [
  { id: 'home', icon: '⌂', C: Home },
  { id: 'challans', icon: '▤', C: Challans },
  { id: 'bills', icon: '₹', C: Bills },
  { id: 'parties', icon: '◎', C: Parties },
  { id: 'items', icon: '▦', C: Items },
  { id: 'reports', icon: '▥', C: Reports },
  { id: 'more', icon: '⋯', C: More },
];

export function App() {
  lang.value; // re-draw on language change
  if (user.value === undefined) return <div class="splash">{t('loading')}</div>;
  if (!user.value) return <Login />;
  const page = PAGES.find((p) => p.id === route.value.page) || PAGES[0];
  const waiting = toMake.value.length;
  return (
    <div class="shell">
      <nav class="rail" aria-label="Main">
        <div class="brand">
          <span class="logo">GT</span>
          <span class="brand-text">
            <b>{t('app')}</b>
            <small>{t('tagline')}</small>
          </span>
        </div>
        {PAGES.map((p) => (
          <a href={'#/' + p.id} class={'nav-item' + (p.id === page.id ? ' on' : '')} aria-current={p.id === page.id ? 'page' : undefined}>
            <span class="nav-icon" aria-hidden="true">
              {p.icon}
            </span>
            <span class="nav-label">{t('nav.' + p.id)}</span>
            {p.id === 'bills' && waiting ? <span class="badge">{waiting}</span> : null}
          </a>
        ))}
      </nav>
      <main class="main">
        <header class="topbar">
          <span class="logo">GT</span>
          <b>{t('app')}</b>
        </header>
        {isTrial() ? <div class="banner info">{t('more.trial')}</div> : null}
        {!online.value ? <div class="banner warn">{t('offline')}</div> : null}
        {loadError.value ? <div class="banner bad">{loadError.value}</div> : null}
        {!db.value.ready ? <div class="splash">{t('loading')}</div> : <page.C />}
      </main>
      <Toast />
      <Confirm />
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [bad, setBad] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setBad('');
    try {
      await signIn(email, password);
      go('home');
    } catch (err) {
      setBad('login.bad');
    }
    setBusy(false);
  }
  return (
    <div class="login">
      <form class="card login-card" onSubmit={submit}>
        <div class="brand big">
          <span class="logo">GT</span>
          <span class="brand-text">
            <b>{t('app')}</b>
            <small>{t('tagline')}</small>
          </span>
        </div>
        <h1>{t('login.title')}</h1>
        <Field label={t('login.email')}>
          <input type="email" autocomplete="username" value={email} onInput={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label={t('login.password')} error={bad}>
          <input type="password" autocomplete="current-password" value={password} onInput={(e) => setPassword(e.target.value)} required />
        </Field>
        <button class="btn primary block" disabled={busy}>
          {busy ? t('loading') : t('login.go')}
        </button>
      </form>
    </div>
  );
}
