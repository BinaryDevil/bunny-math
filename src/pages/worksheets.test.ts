// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { getLang, LANGS } from '../i18n';
import { PAGE_MESSAGES } from '../i18n/pages';
import { decodeCode } from '../lib/codes';
import { LEVELS } from '../lib/generator';
import { GRID_SIZE, GRID_SLUG, gridBlanks, PAGE_LEVELS, QUESTIONS, SITE, sitemap, SLUGS, worksheetPages } from './worksheets';

const CSS = ['assets/index-abc.css'];
const pages = worksheetPages(CSS);
const byPath = new Map(pages.map((p) => [p.path, p.html]));
// happy-dom would try to fetch the stylesheet, so it is renamed before parsing.
const doc = (path: string) => new DOMParser().parseFromString(byPath.get(path)!.replace(/rel="stylesheet"/g, 'rel="css"'), 'text/html');

const placeholders = (msg: string) => [...new Set([...msg.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

describe('page translations', () => {
  const en = PAGE_MESSAGES.en;
  it.each(LANGS.filter((l) => l.id !== 'en'))('$id has the same keys and {placeholders} as English', ({ id }) => {
    expect(Object.keys(PAGE_MESSAGES[id]).sort()).toEqual(Object.keys(en).sort());
    for (const [key, msg] of Object.entries(en)) expect(placeholders(PAGE_MESSAGES[id][key as keyof typeof en]), `${id} ${key}`).toEqual(placeholders(msg));
  });

  it.each(LANGS)('$id has a title for every level and writes numbers with 0–9', ({ id }) => {
    for (const l of PAGE_LEVELS) expect(PAGE_MESSAGES[id][`page.lv.${l.id}` as keyof typeof en].trim()).not.toBe('');
    for (const [key, msg] of Object.entries(PAGE_MESSAGES[id])) {
      expect(msg.trim(), `${id} ${key}`).not.toBe('');
      expect(msg, `${id} ${key}`).not.toMatch(/[\uFF10-\uFF19\uFF0B\uFF0D\uFF1D\uFF1C\uFF1E]/);
    }
  });
});

describe('worksheet pages', () => {
  it('makes an index, one page per level and the times table chart, in every language', () => {
    expect(pages).toHaveLength(LANGS.length * (PAGE_LEVELS.length + 2));
    expect(byPath.has(`zh-tw/worksheets/${GRID_SLUG}/index.html`)).toBe(true);
    expect(Object.values(SLUGS)).not.toContain(GRID_SLUG);
    expect(byPath.has('worksheets/index.html')).toBe(true);
    expect(byPath.has('worksheets/times-tables-2-5-10/index.html')).toBe(true);
    expect(byPath.has('zh-cn/worksheets/times-tables-2-5-10/index.html')).toBe(true);
    expect(new Set(Object.values(SLUGS)).size).toBe(PAGE_LEVELS.length);
  });

  it('keeps a page for every level that had one, and none for the "+ −" levels that mix them', () => {
    expect(PAGE_LEVELS.map((l) => l.id)).toEqual([21, 22, 1, 2, 3, 4, 5, 6, 11, 12, 13, 14]);
    for (const l of LEVELS) expect(l.topics === undefined).toBe(PAGE_LEVELS.includes(l));
  });

  it('leaves the app language as it was', () => {
    expect(getLang()).toBe('en');
  });

  it('prints 20 questions and 20 answers', () => {
    for (const { path } of pages.filter((p) => !p.path.endsWith('worksheets/index.html') && !p.path.includes(GRID_SLUG))) {
      const d = doc(path);
      expect(d.querySelectorAll('.ws-q'), path).toHaveLength(QUESTIONS);
      expect(d.querySelectorAll('.ws-key li'), path).toHaveLength(QUESTIONS);
    }
  });

  it('gives search engines a title, description, canonical address and every translation', () => {
    for (const { path } of pages) {
      const d = doc(path);
      const dir = path.replace(/index\.html$/, '');
      expect(d.title.length, path).toBeGreaterThan(10);
      expect(d.title, path).not.toMatch(/\{|⁠/);
      expect(d.querySelector('meta[name=description]')?.getAttribute('content'), path).not.toMatch(/\{|⁠/);
      expect(d.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(`${SITE}/${dir}`);
      expect(d.querySelectorAll('link[rel=alternate][hreflang]')).toHaveLength(LANGS.length + 1);
      expect(d.querySelectorAll('h1'), path).toHaveLength(1);
      for (const s of d.querySelectorAll('script[type="application/ld+json"]')) expect(() => JSON.parse(s.textContent!)).not.toThrow();
    }
  });

  it('is written in its own language', () => {
    expect(doc('worksheets/times-tables-up-to-10/index.html').documentElement.lang).toBe('en');
    const zh = doc('zh-cn/worksheets/times-tables-up-to-10/index.html');
    expect(zh.documentElement.lang).toBe('zh-CN');
    expect(zh.querySelector('h1')!.textContent).toBe('九九乘法口诀练习题');
  });

  it('links to the stylesheet, the home page and other levels with paths that work from its folder', () => {
    const d = doc('zh-cn/worksheets/times-tables-up-to-10/index.html');
    expect(d.querySelector('link[rel=css]')!.getAttribute('href')).toBe('../../../assets/index-abc.css');
    expect(d.querySelector('.brand')!.getAttribute('href')).toBe('../../../');
    // The youngest's level comes first.
    expect(d.querySelector('.lv-list a')!.getAttribute('href')).toBe('../../../zh-cn/worksheets/addition-subtraction-within-10/');
    expect(doc('worksheets/index.html').querySelector('link[rel=css]')!.getAttribute('href')).toBe('../assets/index-abc.css');
  });

  it('opens the app with a code for the same level, in the same language', () => {
    const d = doc('fr/worksheets/times-tables-2-5-10/index.html');
    const play = new URL(d.querySelector('.page-actions a')!.getAttribute('href')!, 'https://x.test/fr/worksheets/times-tables-2-5-10/');
    expect(play.pathname).toBe('/');
    expect(play.searchParams.get('lang')).toBe('fr');
    expect(decodeCode(play.searchParams.get('code')!)).toMatchObject({ adventure: false, level: 11, length: QUESTIONS });
  });

  it('prints only plain one-digit sums for levels 21–22, for ages 4–6', () => {
    for (const slug of ['addition-subtraction-within-10', 'addition-past-10-subtraction-within-10']) {
      const d = doc(`ja/worksheets/${slug}/index.html`);
      for (const q of d.querySelectorAll('.ws-q > span:last-child')) expect(q.textContent!.trim()).toMatch(/^[1-9] [+−] [1-9] =$/);
      expect(d.querySelectorAll('.ws-q .story, .ws-q .circle')).toHaveLength(0);
      expect(byPath.get(`ja/worksheets/${slug}/index.html`)).toContain('"typicalAgeRange":"4-6"');
    }
    expect(byPath.get('worksheets/times-tables-2-5-10/index.html')).toContain('"typicalAgeRange":"6-9"');
  });

  it('prints a 1–9 times table chart with about half its boxes to fill in, and the full chart as answers', () => {
    const d = doc(`zh-tw/worksheets/${GRID_SLUG}/index.html`);
    const [sheet, key] = d.querySelectorAll('.ws-chart');
    const cells = (t: Element) => [...t.querySelectorAll('tr')].slice(1).map((tr) => [...tr.querySelectorAll('td')]);
    const sheetCells = cells(sheet);
    expect(sheetCells).toHaveLength(GRID_SIZE);
    cells(key).forEach((row, r) => row.forEach((td, c) => expect(td.textContent).toBe(String((r + 1) * (c + 1)))));
    sheetCells.forEach((row, r) => {
      expect(row).toHaveLength(GRID_SIZE);
      const empty = row.filter((td) => td.classList.contains('blank'));
      expect(empty.length).toBeGreaterThanOrEqual(3);
      expect(empty.length).toBeLessThanOrEqual(GRID_SIZE - 2);
      for (const [c, td] of row.entries()) expect(td.textContent).toBe(td.classList.contains('blank') ? '' : String((r + 1) * (c + 1)));
    });
    for (let c = 0; c < GRID_SIZE; c++) {
      const empty = sheetCells.filter((row) => row[c].classList.contains('blank')).length;
      expect(empty).toBeGreaterThanOrEqual(3);
      expect(empty).toBeLessThanOrEqual(GRID_SIZE - 2);
    }
    expect(gridBlanks()).toEqual(gridBlanks());
  });

  it('uses the words parents in Taiwan search for', () => {
    const chart = doc(`zh-tw/worksheets/${GRID_SLUG}/index.html`);
    expect(chart.title).toBe('九九乘法表填空練習題 – 免費下載列印，附答案');
    expect(chart.querySelector('h1')!.textContent).toContain('九九乘法表填空');
    expect(doc('zh-tw/worksheets/index.html').title).toContain('練習題下載');
    expect(doc('zh-tw/worksheets/times-tables-up-to-10/index.html').querySelector('meta[name=description]')!.getAttribute('content')).toContain('下載列印');
  });

  it('lists the times table chart after the times tables up to 10, and not on its own page', () => {
    const hrefs = (path: string) => [...doc(path).querySelectorAll('.lv-list a')].map((a) => a.getAttribute('href')!);
    const index = hrefs('worksheets/index.html');
    const at = index.findIndex((h) => h.endsWith('/times-tables-up-to-10/'));
    expect(index[at + 1]).toBe(`../worksheets/${GRID_SLUG}/`);
    expect(hrefs(`worksheets/${GRID_SLUG}/index.html`).filter((h) => h.includes(GRID_SLUG))).toHaveLength(0);
  });

  it('shows the same questions on every build', () => {
    expect(worksheetPages(CSS)).toEqual(pages);
  });
});

describe('sitemap', () => {
  it('lists the home page and every worksheet page once', () => {
    const xml = sitemap();
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toHaveLength(pages.length + 1);
    expect(new Set(locs).size).toBe(locs.length);
    expect(locs).toContain(`${SITE}/`);
    for (const { path } of pages) expect(locs).toContain(`${SITE}/${path.replace(/index\.html$/, '')}`);
  });
});
