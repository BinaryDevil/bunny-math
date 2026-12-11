import { describe, expect, it } from 'vitest';
import { filesToKeep, serviceWorker, worker, type WorkerScope } from './offline';

const SITE = 'https://bunnyland.app/';

/** A stand-in for the browser's saved copies (Cache Storage), keyed by address. */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    const key = (r: RequestInfo | URL) => (typeof r === 'string' ? r : r instanceof URL ? r.href : r.url);
    return {
      match: async (r: RequestInfo) => store.get(key(r))?.clone(),
      put: async (r: RequestInfo, res: Response) => void store.set(key(r), res),
      addAll: async (reqs: RequestInfo[]) => {
        for (const r of reqs) store.set(key(r), new Response(`saved ${key(r)}`, { status: 200 }));
      },
    } as unknown as Cache;
  };
  return {
    stores,
    caches: { open, keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n) } as unknown as CacheStorage,
  };
}

/** Starts the worker on a fake `self`; `net` answers its requests (or throws, for no internet). */
function start(net: (req: Request) => Promise<Response>, { version = 'v1', waitMs = 50, stores = fakeCaches() } = {}) {
  const on = new Map<string, (e: any) => void>();
  const fetched: string[] = [];
  let claimed = false;
  const sw: WorkerScope = {
    registration: { scope: SITE },
    caches: stores.caches,
    clients: { claim: async () => void (claimed = true) },
    skipWaiting: async () => {},
    fetch: (req) => (fetched.push(req.url), net(req)),
    addEventListener: (type, fn) => void on.set(type, fn),
  };
  worker(sw, version, ['./', 'fr/', 'assets/index-abc.js'], waitMs);
  const lifecycle = async (type: string) => {
    let wait: Promise<unknown> = Promise.resolve();
    on.get(type)!({ waitUntil: (p: Promise<unknown>) => (wait = p) });
    await wait;
  };
  /** What the page would get for this address, or null when the worker leaves it to the browser. */
  const get = async (url: string, method = 'GET') => {
    let answer: Promise<Response> | null = null;
    on.get('fetch')!({ request: new Request(url, { method }), respondWith: (p: Promise<Response>) => (answer = p), waitUntil: () => {} });
    return answer ? await (answer as Promise<Response>) : null;
  };
  return { lifecycle, get, fetched, stores, claimed: () => claimed };
}

const offline = () => Promise.reject(new TypeError('offline'));
const online = (body = 'fresh') => async () => new Response(body, { status: 200 });

describe('working with no internet', () => {
  it('saves the game\'s pages and files when it installs, and opens them with no internet', async () => {
    const w = start(offline);
    await w.lifecycle('install');
    await w.lifecycle('activate');
    expect(w.claimed()).toBe(true);
    expect(await (await w.get(SITE))!.text()).toBe(`saved ${SITE}`);
    expect(await (await w.get(`${SITE}fr/`))!.text()).toBe(`saved ${SITE}fr/`);
    // A shared ?code= link opens the saved game too.
    expect(await (await w.get(`${SITE}?code=ABC`))!.text()).toBe(`saved ${SITE}`);
    expect(await (await w.get(`${SITE}assets/index-abc.js`))!.text()).toBe(`saved ${SITE}assets/index-abc.js`);
  });

  it('shows the newest page when the internet answers, and keeps it for next time', async () => {
    let net = online('new page');
    const w = start(() => net());
    await w.lifecycle('install');
    expect(await (await w.get(SITE))!.text()).toBe('new page');
    net = offline;
    expect(await (await w.get(SITE))!.text()).toBe('new page');
  });

  it('shows the saved page when the internet is too slow to answer', async () => {
    const w = start(() => new Promise(() => {}), { waitMs: 20 });
    await w.lifecycle('install');
    expect(await (await w.get(SITE))!.text()).toBe(`saved ${SITE}`);
  });

  it('keeps a worksheet page once it has been opened', async () => {
    let net = online('sheet');
    const w = start(() => net());
    await w.lifecycle('install');
    const page = `${SITE}zh-tw/worksheets/7-times-table/`;
    await w.get(page);
    net = offline;
    expect(await (await w.get(page))!.text()).toBe('sheet');
    // One never opened can't be shown.
    await expect(w.get(`${SITE}zh-tw/worksheets/grade-2/`)).rejects.toThrow();
  });

  it('uses saved built files without asking the internet', async () => {
    const w = start(online());
    await w.lifecycle('install');
    await w.get(`${SITE}assets/index-abc.js`);
    expect(w.fetched).toEqual([]);
  });

  it('leaves the leaderboard, the daily counts and anything sent alone', async () => {
    const w = start(online());
    await w.lifecycle('install');
    expect(await w.get('https://api.bunnyland.app/leaderboard?player=x')).toBeNull();
    expect(await w.get('https://api.bunnyland.app/events', 'POST')).toBeNull();
    expect(await w.get(`${SITE}something`, 'POST')).toBeNull();
    expect(w.fetched).toEqual([]);
  });

  it('drops the files of older versions once a new one takes over', async () => {
    const stores = fakeCaches();
    await start(online(), { version: 'old', stores }).lifecycle('install');
    const w = start(online(), { version: 'new', stores });
    await w.lifecycle('install');
    await w.lifecycle('activate');
    expect([...stores.stores.keys()]).toEqual(['bunny-math-new']);
  });
});

describe('the files it keeps', () => {
  it('are the game\'s page in each language, its script, stylesheet, woff2 fonts and icons, not the worksheet pages', () => {
    const built = ['index.html', 'fr/index.html', 'zh-tw/index.html', 'worksheets/index.html', 'fr/worksheets/grade-2/index.html', 'sitemap.xml', 'assets/index-a.js', 'assets/index-b.css', 'assets/f-1.woff2', 'assets/f-1.woff'];
    expect(filesToKeep(built)).toEqual(['./', 'fr/', 'zh-tw/', 'assets/f-1.woff2', 'assets/index-a.js', 'assets/index-b.css', 'favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest']);
  });

  it('are all in public/ or the build, and sw.js is plain JavaScript', async () => {
    const { existsSync } = await import('node:fs');
    for (const f of filesToKeep([]).filter((f) => !f.startsWith('assets/'))) expect(existsSync(`public/${f}`), f).toBe(true);
    const js = serviceWorker('abc', ['./']);
    expect(() => new Function(js)).not.toThrow();
    expect(js).not.toMatch(/: (Request|Response|string|Cache)\b/);
  });
});
