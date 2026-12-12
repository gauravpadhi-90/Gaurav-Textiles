// "Install app": puts Gaurav Textile on the phone's or computer's home screen, opening full screen
// like an app. Android and computer browsers offer it themselves; an iPhone needs Share > Add to Home Screen.
import { signal } from '@preact/signals';

export const canInstall = signal(false);
export const installed = signal(false);
let prompt = null;

export function watchInstall() {
  if (typeof window === 'undefined') return;
  installed.value = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e;
    canInstall.value = true;
  });
  window.addEventListener('appinstalled', () => {
    installed.value = true;
    canInstall.value = false;
  });
}

export async function install() {
  if (!prompt) return false;
  prompt.prompt();
  const r = await prompt.userChoice.catch(() => null);
  prompt = null;
  canInstall.value = false;
  return r && r.outcome === 'accepted';
}

export const isIphone = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);
