import { render } from 'preact';
import '@fontsource/baloo-2/latin-500.css';
import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/mochiy-pop-one/latin-400.css';
import './styles.css';
import { App } from './app';

render(<App />, document.getElementById('app')!);

// Keeps the app's files on the device, so it opens and plays with no internet (src/pages/offline.ts).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
