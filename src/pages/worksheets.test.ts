// @vitest-environment happy-dom
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getLang, LANGS } from '../i18n';
import { PAGE_MESSAGES } from '../i18n/pages';
import { decodeCode } from '../lib/codes';
import { LEVELS } from '../lib/generator';
import { GRID_SIZE, GRID_SLUG, gridBlanks, homePages, ogImage, PAGE_LEVELS, QUESTIONS, SHEETS, SITE, sitemap, SLUGS, TABLES, GRADES, gradeSheets, gradeSlug, tableLevel, tableQuestions, tableSlug, WINTER_DAYS, WINTER_LANGS, WINTER_PLAN, WINTER_SLUG, TEACHERS_SLUG, GUIDE_SLUG, worksheetPages } from './worksheets';

const CSS = ['assets/index-abc.css'];
const pages = worksheetPages(CSS);
const byPath = new Map(pages.map((p) => [p.path, p.html]));
// happy-dom would try to fetch the stylesheet, so it is renamed before parsing.
const parse = (html: string) => new DOMParser().parseFromString(html.replace(/rel="stylesheet"/g, 'rel="css"'), 'text/html');
/** The page as it first shows. The other sheets for "New sheet" are left out: parsing all of them, page after page, runs out of memory. */
const doc = (path: string) => parse(byPath.get(path)!.replace(/<template data-sheet>[\s\S]*?<\/template>/g, ''));
/** The page with every sheet "New sheet" can show. */
const fullDoc = (path: string) => parse(byPath.get(path)!);

const hrefsOf = (path: string) => [...doc(path).querySelectorAll('.lv-list a')].map((a) => a.getAttribute('href')!);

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
  it('makes an index, one page per level, the times table chart and one page per times table, in every language', () => {
    expect(pages).toHaveLength(LANGS.length * (PAGE_LEVELS.length + 4 + TABLES.length + GRADES.length) + WINTER_LANGS.length);
    for (const n of TABLES) expect(byPath.has(`ja/worksheets/${tableSlug(n)}/index.html`), `${n}`).toBe(true);
    for (const n of TABLES) expect([...Object.values(SLUGS), GRID_SLUG]).not.toContain(tableSlug(n));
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

  it('has a page for teachers in every language, linked from the worksheet index', () => {
    for (const { id } of LANGS) {
      const dir = `${id === 'en' ? '' : `${id.toLowerCase()}/`}worksheets/`;
      const index = doc(`${dir}index.html`);
      expect([...index.querySelectorAll('.t-link a')].map((a) => a.getAttribute('href')), id).toContain(`${'../'.repeat(dir.split('/').length - 1)}${dir}${TEACHERS_SLUG}/`);
      const d = doc(`${dir}${TEACHERS_SLUG}/index.html`);
      expect(d.querySelectorAll('h2').length, id).toBeGreaterThanOrEqual(5);
      expect(d.body.textContent, id).not.toMatch(/\{|\}/);
      expect(d.querySelector('.lv-list a')).not.toBeNull();
    }
    expect(doc(`worksheets/${TEACHERS_SLUG}/index.html`).body.textContent).toContain('“💡 Show me how”');
  });

  it('has a parents\' guide to the times tables in every language, linked from the index and each table', () => {
    for (const { id } of LANGS) {
      const dir = `${id === 'en' ? '' : `${id.toLowerCase()}/`}worksheets/`;
      const href = `${'../'.repeat(dir.split('/').length - 1)}${dir}${GUIDE_SLUG}/`;
      expect([...doc(`${dir}index.html`).querySelectorAll('.t-link a')].map((a) => a.getAttribute('href')), id).toContain(href);
      expect(doc(`${dir}7-times-table/index.html`).querySelector('.t-link a')!.getAttribute('href'), id).toBe(`../${href}`);
      const d = doc(`${dir}${GUIDE_SLUG}/index.html`);
      expect(d.querySelectorAll('article h2'), id).toHaveLength(5);
      expect(d.querySelectorAll('.lv-list a'), id).toHaveLength(TABLES.length);
      expect(d.body.textContent, id).not.toMatch(/\{|\}/);
    }
  });

  it('leaves the app language as it was', () => {
    expect(getLang()).toBe('en');
  });

  it('prints 20 questions and 20 answers', () => {
    for (const { path } of pages.filter((p) => !p.path.endsWith('worksheets/index.html') && !p.path.includes(GRID_SLUG) && !/grade-\d/.test(p.path) && !p.path.includes(WINTER_SLUG) && !p.path.includes(TEACHERS_SLUG) && !p.path.includes(GUIDE_SLUG))) {
      const d = doc(path);
      expect(d.querySelectorAll('.ws-q'), path).toHaveLength(QUESTIONS);
      expect(d.querySelectorAll('.ws-key li'), path).toHaveLength(QUESTIONS);
    }
  }, 60_000);

  it('gives search engines a title, description, canonical address and every translation', () => {
    for (const { path } of pages) {
      const d = doc(path);
      const dir = path.replace(/index\.html$/, '');
      expect(d.title.length, path).toBeGreaterThan(10);
      expect(d.title, path).not.toMatch(/\{|⁠/);
      expect(d.querySelector('meta[name=description]')?.getAttribute('content'), path).not.toMatch(/\{|⁠/);
      expect(d.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(`${SITE}/${dir}`);
      expect(d.querySelectorAll('link[rel=alternate][hreflang]'), path).toHaveLength(path.includes(WINTER_SLUG) ? 1 : LANGS.length + 1);
      expect(d.querySelectorAll('h1'), path).toHaveLength(1);
      for (const s of d.querySelectorAll('script[type="application/ld+json"]')) expect(() => JSON.parse(s.textContent!)).not.toThrow();
    }
  }, 60_000);

  it('holds more sheets for "New sheet", each with its own questions, and shows the first without JavaScript', () => {
    for (const path of ['worksheets/addition-subtraction-within-20/index.html', 'fr/worksheets/7-times-table/index.html', `zh-tw/worksheets/${GRID_SLUG}/index.html`]) {
      const d = fullDoc(path);
      const sheets = [d.querySelector('[data-sheets]')!.innerHTML, ...[...d.querySelectorAll('template[data-sheet]')].map((t) => t.innerHTML)];
      expect(sheets, path).toHaveLength(SHEETS);
      expect(new Set(sheets).size, path).toBe(SHEETS);
      for (const html of sheets) {
        const sheet = new DOMParser().parseFromString(html, 'text/html');
        expect(sheet.querySelectorAll('.ws-page'), path).toHaveLength(1);
        expect(sheet.querySelectorAll('.ws-answers'), path).toHaveLength(1);
        if (!path.includes(GRID_SLUG)) expect(sheet.querySelectorAll('.ws-q'), path).toHaveLength(QUESTIONS);
      }
      // The button only shows once the script runs.
      expect(d.querySelector('[data-new-sheet]')!.hasAttribute('hidden'), path).toBe(true);
    }
    // Every language opens on the same first sheet.
    const first = doc('worksheets/addition-subtraction-within-20/index.html').querySelector('[data-sheets] .ws-q')!.textContent;
    expect(first).toBe(doc('fr/worksheets/addition-subtraction-within-20/index.html').querySelector('[data-sheets] .ws-q')!.textContent);
  });

  it('"New sheet" swaps sheets, and after a print the next visit opens on a new one', () => {
    const path = 'worksheets/addition-subtraction-within-20/index.html';
    const page = fullDoc(path);
    const script = [...page.querySelectorAll('script:not([type])')].map((s) => s.textContent!).find((s) => s.includes('data-sheets'))!;
    const visit = () => {
      document.body.innerHTML = page.body.innerHTML;
      new Function(script)();
      return {
        first: () => document.querySelector('[data-sheets] .ws-q')!.textContent,
        button: document.querySelector<HTMLButtonElement>('[data-new-sheet]')!,
      };
    };
    localStorage.clear();
    const a = visit();
    expect(a.button.hidden).toBe(false);
    const s0 = a.first();
    a.button.click();
    const s1 = a.first();
    expect(s1).not.toBe(s0);
    for (let i = 0; i < SHEETS; i++) a.button.click();
    expect(a.first()).toBe(s1);
    // Printed sheet 2 (index 1): the next visit opens on sheet 3.
    dispatchEvent(new Event('beforeprint'));
    const b = visit();
    expect([s0, s1]).not.toContain(b.first());
    localStorage.clear();
    document.body.innerHTML = '';
  });

  it('is written in its own language', () => {
    expect(doc('worksheets/times-tables-up-to-10/index.html').documentElement.lang).toBe('en');
    const zh = doc('zh-cn/worksheets/times-tables-up-to-10/index.html');
    expect(zh.documentElement.lang).toBe('zh-CN');
    expect(zh.querySelector('h1')!.textContent).toBe('九九乘法口诀练习题');
  });

  it('links to the stylesheet, the home page and other levels with paths that work from its folder', () => {
    const d = doc('zh-cn/worksheets/addition-past-10-subtraction-within-10/index.html');
    expect(d.querySelector('link[rel=css]')!.getAttribute('href')).toBe('../../../assets/index-abc.css');
    // The game in the page's own language: its brand, footer and "Play" links don't drop the language.
    expect(d.querySelector('.brand')!.getAttribute('href')).toBe('../../../zh-cn/');
    expect(d.querySelector('.page-foot a')!.getAttribute('href')).toBe('../../../zh-cn/');
    expect(doc('fr/worksheets/for-teachers/index.html').querySelector('.page-actions a')!.getAttribute('href')).toBe('../../../fr/');
    expect(doc('worksheets/index.html').querySelector('.brand')!.getAttribute('href')).toBe('../');
    // The youngest's level comes first.
    expect(d.querySelector('.lv-list a')!.getAttribute('href')).toBe('../../../zh-cn/worksheets/addition-subtraction-within-10/');
    expect(doc('worksheets/index.html').querySelector('link[rel=css]')!.getAttribute('href')).toBe('../assets/index-abc.css');
  });

  it('keeps a sheet page short: one line above the sheet, and only its own group below', () => {
    for (const slug of ['times-tables-up-to-10', GRID_SLUG, '7-times-table']) {
      const d = doc(`worksheets/${slug}/index.html`);
      expect(d.querySelectorAll('main > .no-print .lead')).toHaveLength(1);
      expect(d.querySelectorAll('section.no-print .lv-list')).toHaveLength(1);
      expect(d.querySelector('.tt-all a')!.getAttribute('href')).toBe('../../worksheets/');
    }
    const hrefs = [...doc('worksheets/times-tables-up-to-10/index.html').querySelectorAll('.lv-list a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toContain(`../../worksheets/${GRID_SLUG}/`);
    expect(hrefs).not.toContain('../../worksheets/addition-subtraction-within-10/');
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

  it('gives each times table 20 questions on that table only, from × 1 to × 10, with dividing and missing numbers', () => {
    for (const n of TABLES) {
      const qs = tableQuestions(n);
      expect(qs).toHaveLength(QUESTIONS);
      for (const { fact } of qs) {
        expect([fact.a, fact.b], `${n}: ${fact.a} ${fact.op} ${fact.b}`).toContain(n);
        if (fact.op === '×') expect(fact.c).toBe(fact.a * fact.b);
        else expect(fact.a).toBe(fact.b * fact.c);
      }
      expect(qs.filter((q) => q.fact.op === '÷')).toHaveLength(5);
      expect(qs.filter((q) => q.kind === 'missing')).toHaveLength(5);
      const ks = qs.filter((q) => q.kind === 'type' && q.fact.op === '×').map((q) => (q.fact.a === n ? q.fact.b : q.fact.a));
      expect(ks.sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    }
  });

  it('shows the times table itself on its page, and opens the app at a level that has it', () => {
    const d = doc(`zh-tw/worksheets/${tableSlug(7)}/index.html`);
    expect(d.title).toBe('7的乘法練習題 – 免費下載列印，附答案');
    expect([...d.querySelectorAll('.tt-list li')].map((li) => li.textContent)).toEqual(Array.from({ length: 10 }, (_, i) => `7 × ${i + 1} = ${7 * (i + 1)}`));
    expect(d.querySelectorAll('.ws-q')).toHaveLength(QUESTIONS);
    const play = new URL(d.querySelector('.page-actions a')!.getAttribute('href')!, 'https://x.test/zh-tw/worksheets/7-times-table/');
    expect(play.searchParams.get('lang')).toBe('zh-TW');
    expect(decodeCode(play.searchParams.get('code')!)).toMatchObject({ adventure: false, level: tableLevel(7), length: QUESTIONS });
    expect([tableLevel(2), tableLevel(5), tableLevel(10), tableLevel(3), tableLevel(7)]).toEqual([11, 11, 11, 12, 13]);
  });

  it('links every page to each times table, but not a table to itself', () => {
    const hrefs = (path: string) => [...doc(path).querySelectorAll('.lv-list a')].map((a) => a.getAttribute('href')!);
    for (const n of TABLES) expect(hrefs('worksheets/index.html')).toContain(`../worksheets/${tableSlug(n)}/`);
    const own = hrefs(`de/worksheets/${tableSlug(4)}/index.html`);
    expect(own.filter((h) => h.includes(tableSlug(4)))).toHaveLength(0);
    expect(own).toContain(`../../../de/worksheets/${tableSlug(5)}/`);
  });

  it('gives each grade a page that links to its sheets, easiest first, and to the other grades', () => {
    for (const n of GRADES) {
      const d = doc(`zh-tw/worksheets/${gradeSlug(n)}/index.html`);
      const first = [...d.querySelector('main .lv-list')!.querySelectorAll('a')].map((a) => a.getAttribute('href')!);
      expect(first).toHaveLength(gradeSheets('zh-TW', n).length);
      for (const h of first) expect(byPath.has(new URL(h, `https://x.test/zh-tw/worksheets/${gradeSlug(n)}/`).pathname.slice(1) + 'index.html'), h).toBe(true);
      const all = [...d.querySelectorAll('.lv-list a')].map((a) => a.getAttribute('href')!);
      for (const m of GRADES) expect(all.some((h) => h.endsWith(`/${gradeSlug(m)}/`)), `${n} → ${m}`).toBe(m !== n);
    }
    expect(doc(`zh-tw/worksheets/${gradeSlug(1)}/index.html`).title).toBe('國小一年級數學練習題 – 免費下載列印，附答案');
    expect(doc(`de/worksheets/${gradeSlug(3)}/index.html`).querySelector('h1')!.textContent).toBe('Mathe-Arbeitsblätter 3. Klasse');
    expect(hrefsOf('worksheets/index.html')).toContain(`../worksheets/${gradeSlug(2)}/`);
    // Taiwan learns the whole times table in grade 2; the US mostly in grade 3.
    expect(gradeSheets('zh-TW', 2)).toContain(13);
    expect(gradeSheets('en', 2)).not.toContain(13);
    expect(gradeSheets('en', 3)).toContain(13);
  });

  it('gives Taiwan a winter break pack: 15 days per grade, each with its answers, printed one grade at a time', () => {
    const path = `zh-tw/worksheets/${WINTER_SLUG}/index.html`;
    const d = doc(path);
    expect(d.documentElement.lang).toBe('zh-TW');
    expect(d.title).toContain('寒假數學練習題');
    // Only in Traditional Chinese, so it names no translations.
    expect([...d.querySelectorAll('link[rel=alternate][hreflang]')].map((l) => l.getAttribute('hreflang'))).toEqual(['zh-TW']);
    expect(d.querySelector('.langs a[hreflang=en]')!.getAttribute('href')).toBe('../../../worksheets/');
    expect(pages.filter((p) => p.path.endsWith(`/${WINTER_SLUG}/index.html`)).map((p) => p.path)).toEqual([path]);
    const packs = [...d.querySelectorAll('.wb-grade')];
    expect(packs.map((g) => g.getAttribute('data-g'))).toEqual(GRADES.map((n) => `g${n}`));
    for (const [i, g] of packs.entries()) {
      const grade = GRADES[i];
      expect(WINTER_PLAN[grade]).toHaveLength(WINTER_DAYS);
      expect(g.querySelectorAll('.ws-page'), `grade ${grade}`).toHaveLength(WINTER_DAYS);
      expect(g.querySelectorAll('.ws-key'), `grade ${grade}`).toHaveLength(WINTER_DAYS);
      expect(g.querySelector('button')!.getAttribute('onclick')).toBe(`wbPrint('g${grade}')`);
      for (const [day, sheet] of [...g.querySelectorAll('.ws-page')].entries()) {
        expect(sheet.querySelector('.ws-sub')!.textContent!.replace(/⁠/g, '')).toMatch(new RegExp(`^第${day + 1}天 · `));
        if (WINTER_PLAN[grade][day] === 'grid') expect(sheet.querySelectorAll('.ws-chart td.blank').length).toBeGreaterThan(20);
        else expect(sheet.querySelectorAll('.ws-q')).toHaveLength(QUESTIONS);
      }
      // Every day has different sums.
      const sums = [...g.querySelectorAll('.ws-page')].map((s) => s.querySelector('.ws-grid, .ws-chart')!.textContent);
      expect(new Set(sums).size).toBe(WINTER_DAYS);
    }
    expect(d.querySelectorAll('h1')).toHaveLength(1);
    // Linked from Taiwan's index and grade pages, and from no other language.
    for (const from of ['zh-tw/worksheets/index.html', `zh-tw/worksheets/${gradeSlug(2)}/index.html`])
      expect(doc(from).querySelector('.wb-link a')!.getAttribute('href'), from).toMatch(new RegExp(`zh-tw/worksheets/${WINTER_SLUG}/$`));
    expect(doc('zh-cn/worksheets/index.html').querySelector('.wb-link')).toBeNull();
  });

  it('shows the same questions on every build', () => {
    expect(worksheetPages(CSS)).toEqual(pages);
  });
});

describe('sitemap', () => {
  it('lists the home page and every worksheet page once', () => {
    const xml = sitemap();
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toHaveLength(pages.length + LANGS.length);
    expect(new Set(locs).size).toBe(locs.length);
    expect(locs).toContain(`${SITE}/`);
    expect(locs).toContain(`${SITE}/zh-tw/`);
    for (const { path } of pages) expect(locs).toContain(`${SITE}/${path.replace(/index\.html$/, '')}`);
  });
});

describe('print counts', () => {
  it('are off unless the server address is given', () => {
    expect(pages.some((p) => p.html.includes('sendBeacon'))).toBe(false);
  });

  it('send only the page and its language', () => {
    const counted = worksheetPages(CSS, { api: 'https://api.test/' });
    const page = counted.find((p) => p.path === 'zh-tw/worksheets/7-times-table/index.html');
    expect(page?.html).toContain(
      `navigator.sendBeacon("https://api.test/events","{\\"kind\\":\\"print-page\\",\\"lang\\":\\"zh-TW\\",\\"detail\\":\\"7-times-table\\"}")`,
    );
    const index = counted.find((p) => p.path === 'worksheets/index.html');
    expect(index?.html).toContain('\\"detail\\":\\"worksheets\\"');
    // Every page counts, and nothing else on it changes.
    expect(counted.every((p) => p.html.includes('beforeprint'))).toBe(true);
    expect(counted.map((p) => p.html.replace(/<script>addEventListener\('beforeprint'.*<\/script>\n/, ''))).toEqual(pages.map((p) => p.html));
  });
});

describe('the game\'s page in every language', () => {
  const home = homePages(readFileSync('index.html', 'utf8'));
  const page = (path: string) => new DOMParser().parseFromString(home.find((p) => p.path === path)!.html, 'text/html');
  const meta = (d: Document, sel: string) => d.querySelector(sel)!.getAttribute('content');

  it('keeps English at the site root and makes /fr/, /zh-tw/ and so on, each listing all the others', () => {
    expect(home.map((p) => p.path)).toEqual(LANGS.map((l) => (l.id === 'en' ? 'index.html' : `${l.id.toLowerCase()}/index.html`)));
    for (const { path } of home) {
      const alts = [...page(path).querySelectorAll('link[rel=alternate]')].map((l) => [l.getAttribute('hreflang'), l.getAttribute('href')]);
      expect(alts).toContainEqual(['zh-TW', `${SITE}/zh-tw/`]);
      expect(alts).toContainEqual(['en', `${SITE}/`]);
      expect(alts).toContainEqual(['x-default', `${SITE}/`]);
      expect(alts).toHaveLength(LANGS.length + 1);
    }
    expect(page('index.html').documentElement.lang).toBe('en');
    expect(page('index.html').querySelector('base')).toBeNull();
  });

  it('gives search results and link previews in the page\'s language, with its own picture', () => {
    const d = page('zh-tw/index.html');
    expect(d.documentElement.lang).toBe('zh-TW');
    expect(d.title).toBe('小兔數學 – 小學數學練習');
    expect(meta(d, 'meta[name=description]')).toBe(PAGE_MESSAGES['zh-TW']['home.desc']);
    expect(meta(d, 'meta[property="og:title"]')).toBe('小兔數學 🐰');
    expect(meta(d, 'meta[property="og:url"]')).toBe(`${SITE}/zh-tw/`);
    expect(meta(d, 'meta[property="og:image"]')).toBe(`${SITE}/og-zh-tw.png`);
    expect(d.querySelector('link[rel=canonical]')!.getAttribute('href')).toBe(`${SITE}/zh-tw/`);
    expect(JSON.parse(d.querySelector('script[type="application/ld+json"]')!.textContent!)).toMatchObject({ name: '小兔數學', url: `${SITE}/zh-tw/` });
    expect(d.querySelector('noscript')!.innerHTML).toContain('zh-tw/worksheets/');
    // The same app: its links work from the site root.
    expect(d.querySelector('base')!.getAttribute('href')).toBe('../');
    expect(d.querySelector('script[type=module]')!.getAttribute('src')).toBe(page('index.html').querySelector('script[type=module]')!.getAttribute('src'));
  });

  it('has a link-preview picture for every language, used by the worksheet pages too', () => {
    for (const { id } of LANGS) expect(existsSync(`public/${ogImage(id)}`), ogImage(id)).toBe(true);
    expect(ogImage('en')).toBe('og.png');
    expect(doc('ko/worksheets/index.html').querySelector('meta[property="og:image"]')!.getAttribute('content')).toBe(`${SITE}/og-ko.png`);
  });
});
