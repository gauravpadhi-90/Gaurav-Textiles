import { render } from 'preact';
import { App } from './ui/App.jsx';
import { start } from './store/index.js';
import { watchInstall } from './ui/install.js';
import './ui/app.css';

start();
watchInstall();
if ('serviceWorker' in navigator && import.meta.env.PROD && !import.meta.env.VITE_SAMPLE) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {});
}
render(<App />, document.getElementById('app'));
