/**
 * The service worker (sw.js), so the app opens and plays with no internet, as an app added to the
 * home screen should. Written into dist/ by the build (vite.config.ts), with the files to keep.
 *
 * - The game's pages, its script, stylesheet, fonts and icons are saved when the worker installs.
 * - Pages (the game and the worksheet pages) come from the internet when it answers within a few
 *   seconds, and the saved copy is refreshed; with no answer, the saved copy is shown.
 * - Built files (/assets/, whose names change with every build) come from the saved copy first.
 * - Requests to other addresses (the leaderboard and the daily counts, on their own server) are
 *   left alone, so they work, or fail, just as they would without the worker.
 */

/** The parts of a service worker's `self` that the worker uses (and a test can stand in for). */
export type WorkerScope = {
  registration: { scope: string };
  caches: CacheStorage;
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  fetch(req: Request): Promise<Response>;
  addEventListener(type: string, fn: (e: any) => void): void;
};

/**
 * The worker itself. It runs in the browser as written here (the build copies its source into
 * sw.js), so it uses nothing from outside the function and only syntax that Safari 15 understands.
 */
export function worker(sw: WorkerScope, version: string, files: string[], waitMs: number): void {
  const NAME = 'bunny-math-' + version;
  const site = new URL(sw.registration.scope);
  const keyOf = (u: URL) => u.origin + u.pathname;

  sw.addEventListener('install', (e) => {
    e.waitUntil(
      sw.caches
        .open(NAME)
        .then((cache) => cache.addAll(files.map((f) => new Request(new URL(f, site).href, { cache: 'reload' }))))
        .then(() => sw.skipWaiting()),
    );
  });

  sw.addEventListener('activate', (e) => {
    e.waitUntil(
      sw.caches
        .keys()
        .then((names) => Promise.all(names.filter((n) => n.indexOf('bunny-math-') === 0 && n !== NAME).map((n) => sw.caches.delete(n))))
        .then(() => sw.clients.claim()),
    );
  });

  sw.addEventListener('fetch', (e) => {
    const req: Request = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== site.origin) return;
    if (url.pathname.indexOf('/assets/') >= 0) e.respondWith(savedFirst(req));
    else e.respondWith(internetFirst(req, keyOf(url), e));
  });

  const keep = (cache: Cache, key: string, res: Response) => {
    if (res.status === 200 && (res.type === 'basic' || res.type === 'default')) return cache.put(key, res.clone());
  };

  async function savedFirst(req: Request): Promise<Response> {
    const cache = await sw.caches.open(NAME);
    const saved = await cache.match(req.url);
    if (saved) return saved;
    const res = await sw.fetch(req);
    await keep(cache, req.url, res);
    return res;
  }

  /** A page, saved under its address without "?..." (a ?code= link opens the same page). */
  async function internetFirst(req: Request, key: string, e: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    const cache = await sw.caches.open(NAME);
    const fresh = sw.fetch(req).then(async (res) => {
      await keep(cache, key, res);
      return res;
    });
    e.waitUntil(fresh.catch(() => null));
    const saved = await cache.match(key);
    if (!saved) return fresh;
    return new Promise<Response>((resolve) => {
      const timer = setTimeout(() => resolve(saved), waitMs);
      fresh.then(
        (res) => {
          clearTimeout(timer);
          resolve(res);
        },
        () => {
          clearTimeout(timer);
          resolve(saved);
        },
      );
    });
  }
}

/** How long a page waits for the internet before showing the saved copy. */
export const WAIT_MS = 4000;

/** The files the worker saves when it installs, from the built files' paths (relative to the site root). */
export function filesToKeep(built: string[]): string[] {
  // The game's page in each language (index.html, fr/index.html), saved as "./" and "fr/".
  const pages = built.filter((f) => /^([a-z]{2}(-[a-z]{2})?\/)?index\.html$/.test(f)).map((f) => f.replace(/index\.html$/, '') || './');
  // The script, stylesheet and fonts. Every browser that runs a service worker reads woff2, so not the woff copies.
  const assets = built.filter((f) => /^assets\/.*\.(js|css|woff2)$/.test(f));
  const icons = ['favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
  return [...pages.sort(), ...assets.sort(), ...icons];
}

/** sw.js: the worker, with this build's version and files. */
export function serviceWorker(version: string, files: string[]): string {
  return `// Made by the build from src/pages/offline.ts. Lets the app open and play with no internet.
(${worker.toString()})(self, ${JSON.stringify(version)}, ${JSON.stringify(files)}, ${WAIT_MS});
`;
}
