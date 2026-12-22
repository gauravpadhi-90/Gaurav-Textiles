import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { t } from '../i18n.js';

// ---- simple hash routing: #/bills, #/challans/new, #/parties/abc ----
export const route = signal(readRoute());
function readRoute() {
  const h = (typeof location !== 'undefined' && location.hash.replace(/^#\/?/, '')) || 'home';
  const [page, id, extra] = h.split('/');
  return { page: page || 'home', id: id ? decodeURIComponent(id) : '', extra: extra || '' };
}
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => (route.value = readRoute()));
export function go(path) {
  location.hash = '#/' + path;
}

// ---- toast ----
export const toast = signal(null);
let toastTimer;
export function say(text, kind = 'ok') {
  clearTimeout(toastTimer);
  toast.value = { text, kind };
  toastTimer = setTimeout(() => (toast.value = null), 2600);
}
export function Toast() {
  const v = toast.value;
  if (!v) return null;
  return (
    <div class={'toast ' + v.kind} role="status">
      {v.text}
    </div>
  );
}

// ---- confirm ----
const ask = signal(null);
export function confirmBox(text, yesLabel) {
  return new Promise((resolve) => (ask.value = { text, yesLabel, resolve }));
}
export function Confirm() {
  const v = ask.value;
  if (!v) return null;
  const done = (r) => {
    ask.value = null;
    v.resolve(r);
  };
  return (
    <div class="scrim" onClick={() => done(false)}>
      <div class="dialog" role="alertdialog" onClick={(e) => e.stopPropagation()}>
        <p>{v.text}</p>
        <div class="row end">
          <button class="btn ghost" onClick={() => done(false)}>
            {t('no')}
          </button>
          <button class="btn danger" onClick={() => done(true)}>
            {v.yesLabel || t('yes')}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- sheet (slides up on phone, centred panel on big screen) ----
export function Sheet({ title, onClose, children, wide, full }) {
  const ref = useRef();
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    document.body.classList.add('locked');
    const first = ref.current && ref.current.querySelector('input,select,textarea');
    if (first && window.innerWidth > 700) first.focus();
    return () => {
      document.removeEventListener('keydown', k);
      document.body.classList.remove('locked');
    };
  }, []);
  return (
    <div class="scrim" onClick={onClose}>
      <div class={'sheet' + (wide ? ' wide' : '') + (full ? ' full' : '')} ref={ref} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header class="sheet-head">
          <h2>{title}</h2>
          <button class="icon-btn" aria-label={t('close')} onClick={onClose}>
            ✕
          </button>
        </header>
        <div class="sheet-body">{children}</div>
      </div>
    </div>
  );
}

// ---- form field ----
export function Field({ label, error, hint, children }) {
  return (
    <label class={'field' + (error ? ' bad' : '')}>
      <span class="label">{label}</span>
      {children}
      {error ? <span class="err">{t(error)}</span> : hint ? <span class="hint">{hint}</span> : null}
    </label>
  );
}

export function Empty({ children }) {
  return <div class="empty">{children}</div>;
}

// Under a long list cut short: shows the next part. n = how many are still hidden.
export function More({ n, onClick }) {
  if (n <= 0) return null;
  return (
    <button type="button" class="btn ghost" onClick={onClick}>
      {t('showMore', { n })}
    </button>
  );
}

export function PageHead({ title, children }) {
  return (
    <div class="page-head">
      <h1>{title}</h1>
      <div class="row">{children}</div>
    </div>
  );
}

export function Seg({ value, options, onChange }) {
  return (
    <div class="seg" role="tablist">
      {options.map((o) => (
        <button role="tab" aria-selected={value === o.id} class={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
          {o.count != null ? <span class="count">{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function download(name, text, type = 'text/csv') {
  const blob = new Blob(['﻿' + text], { type: type + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}
