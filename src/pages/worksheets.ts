/**
 * Static worksheet pages for search engines: one page per level in every language, plus an
 * index of them, a sitemap, and nothing that needs JavaScript. `npm run build` writes them
 * into dist/ (see vite.config.ts), next to the app.
 *
 *   /worksheets/                          English index
 *   /worksheets/times-tables-2-5-10/      one level, in English
 *   /zh-cn/worksheets/…                   the same in another language
 *   /worksheets/times-table-fill-in/      a 1–9 times table chart with boxes to fill in
 *   /worksheets/7-times-table/            one times table, 2 to 10
 *   /worksheets/grade-2/                  the sheets that fit one school grade, 1 to 3
 *
 * Each sheet uses a fixed seed, so a page shows the same questions on every build.
 * The page's words are in src/i18n/pages.ts, the sheet's in the app's own messages, and the
 * printed sheet uses the app's own styles.
 */
import { activate, format, getLang, LANGS, t, type Lang, type MessageKey, type Params } from '../i18n';
import { PAGE_MESSAGES, type PageKey } from '../i18n/pages';
import { encodeCode } from '../lib/codes';
import { GRID_SLUG, worksheetDir } from '../lib/pagePaths';
import { makeRng } from '../lib/rng';
import { levelOf, LEVELS, opSymbol } from '../lib/generator';
import type { LevelId, Mode, Question } from '../lib/types';
import { keyAnswer, makeSheets } from '../lib/worksheet';

export const SITE = 'https://bunnyland.app';
export const QUESTIONS = 20;

/**
 * The address of each level's page. Never rename one: other sites and search results link to them.
 * The "+ −" levels that mix older ones (31–33) have no page: each of their parts has its own.
 */
export const SLUGS: Partial<Record<LevelId, string>> = {
  1: 'addition-subtraction-within-20',
  2: 'addition-subtraction-no-carrying',
  3: 'addition-subtraction-carrying-borrowing',
  4: 'two-digit-addition-subtraction',
  5: 'three-digit-addition-subtraction',
  6: 'three-digit-regrouping',
  11: 'times-tables-2-5-10',
  12: 'times-tables-up-to-5',
  13: 'times-tables-up-to-10',
  14: 'multiplication-division-2-digit-by-1-digit',
  21: 'addition-subtraction-within-10',
  22: 'addition-past-10-subtraction-within-10',
};

/** The times table chart to fill in. Never rename it either (it lives in src/lib/pagePaths.ts, for the app's link to it). */
export { GRID_SLUG };

/** The single times tables with a page of their own. */
export const TABLES = [2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export type Table = (typeof TABLES)[number];
/** A single times table's page: "x7" is the 7 times table. */
type TableId = `x${Table}`;
const tableId = (n: Table): TableId => `x${n}`;
const isTable = (id: PageId): id is TableId => typeof id === 'string' && id.startsWith('x');
const tableOf = (id: TableId) => Number(id.slice(1)) as Table;
/** A table's address. Never rename it: other sites and search results link to it. */
export const tableSlug = (n: Table) => `${n}-times-table`;

/** School grades with a page listing the sheets that fit them. */
export const GRADES = [1, 2, 3] as const;
export type Grade = (typeof GRADES)[number];
type GradeId = `g${Grade}`;
const gradeId = (n: Grade): GradeId => `g${n}`;
const isGrade = (id: PageId): id is GradeId => typeof id === 'string' && id.startsWith('g') && id !== 'grid';
const gradeOf = (id: GradeId) => Number(id.slice(1)) as Grade;
/** A grade's address. Never rename it either. */
export const gradeSlug = (n: Grade) => `grade-${n}`;

/**
 * The sheets on each grade's page, easiest first. Taiwan, China, Japan, Korea and Germany teach all
 * the times tables in grade 2; the US, UK, France, Spain and Brazil mostly in grade 3. Each grade
 * page also says to try the grade above or below, since schools differ.
 */
const EARLY_TABLES: Lang[] = ['zh-CN', 'zh-TW', 'ja', 'ko', 'de'];
const GRADE_SHEETS: Record<'early' | 'late', Record<Grade, PageId[]>> = {
  early: {
    1: [21, 22, 1, 2],
    2: [3, 4, 11, 'x2', 'x5', 'x10', 12, 'x3', 'x4', 13, 'x6', 'x7', 'x8', 'x9', 'grid'],
    3: [5, 6, 'grid', 13, 14],
  },
  late: {
    1: [21, 22, 1, 2],
    2: [2, 3, 4, 11, 'x2', 'x5', 'x10', 12, 'x3', 'x4'],
    3: [5, 6, 13, 'grid', 'x6', 'x7', 'x8', 'x9', 14],
  },
};
export const gradeSheets = (lang: Lang, n: Grade): PageId[] => GRADE_SHEETS[EARLY_TABLES.includes(lang) ? 'early' : 'late'][n];
const GRADE_EXAMPLE: Record<Grade, string> = { 1: '8 + 5', 2: '46 + 37 · 5 × 3', 3: '325 + 148 · 23 × 4' };

/** A level's page, the times table chart's, a single table's, or a grade's. */
type PageId = LevelId | 'grid' | TableId | GradeId;

export type Page = { path: string; html: string };

const slugOf = (id: PageId) =>
  id === 'grid' ? GRID_SLUG : isTable(id) ? tableSlug(tableOf(id)) : isGrade(id) ? gradeSlug(gradeOf(id)) : SLUGS[id]!;

/** The levels with a page, in the app's order. */
export const PAGE_LEVELS = LEVELS.filter((l) => SLUGS[l.id] !== undefined);

/** Where a page lives, from the site root, ending in "/". English has no language folder. */
const dirOf = (lang: Lang, id?: PageId) => `${worksheetDir(lang)}${id ? `${slugOf(id)}/` : ''}`;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** For titles and descriptions: without the invisible word joiners t() adds in Chinese, Japanese and Korean. */
const plain = (s: string) => s.replace(/⁠/g, '');
/** A message from src/i18n/pages.ts, in the current language. */
const p = (key: PageKey, params?: Params) => format(PAGE_MESSAGES[getLang()][key], params);
const tx = (key: MessageKey, params?: Params) => esc(t(key, params));
const px = (key: PageKey, params?: Params) => esc(p(key, params));
const topic = (level: LevelId) => p(`page.lv.${level}` as PageKey);
const json = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');

/** Same seed in every language, so a translated page shows the same sums. */
const seedFor = (level: LevelId) => 1000 + level;

function box(circle = false) {
  return `<span class="box${circle ? ' circle' : ''}"></span>`;
}

/** One question as printed. Keep in step with PrintedQuestion in components/Worksheet.tsx. */
function questionHtml(q: Question): string {
  const { a, op, b, c } = q.fact;
  const s = opSymbol(op);
  switch (q.kind) {
    case 'missing':
      return q.hide === 'a' ? `${box()} ${s} ${b} = ${c}` : `${a} ${s} ${box()} = ${c}`;
    case 'compare':
      return `${a} ${s} ${b} ${box(true)} ${q.than}`;
    case 'story':
      return `<span class="story">${q.story.emoji} ${tx(`story.${q.story.id}.text` as MessageKey, { a, b })}</span>${tx(`story.${q.story.id}.ask` as MessageKey)} ${box()}`;
    default:
      return `${a} ${s} ${b} = ${box()}`;
  }
}

function sheetHtml(level: LevelId): string {
  const [questions] = makeSheets(level, QUESTIONS, 1, seedFor(level));
  return `<article class="sheet-paper ws-page">
<header class="ws-head"><div><p class="ws-title">${tx('app.name')} 🐰</p><p class="ws-sub">${tx(`level.${level}.name` as MessageKey)} · ${tx(`level.${level}.blurb` as MessageKey)}</p></div>
<div class="ws-lines"><span>${tx('ws.name')} ____________________</span><span>${tx('ws.date')} ____________</span></div></header>
<div class="ws-grid">
${questions.map((q, i) => `<div class="ws-q"><span class="n">${i + 1}.</span><span>${questionHtml(q)}</span></div>`).join('\n')}
</div>
</article>
<article class="sheet-paper ws-answers"><p class="ws-title">${tx('ws.answers')}</p>
<section class="ws-key"><ol>${questions.map((q) => `<li>${esc(String(keyAnswer(q)))}</li>`).join('')}</ol></section>
</article>`;
}

/** 20 questions on one times table: n × k both ways round, a missing number, and dividing by n. Fixed seed per table. */
export function tableQuestions(n: Table): Question[] {
  const r = makeRng(3000 + n);
  const ks = () => r.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const times = ks().map((k, i): Question => {
    const flip = r.chance(0.4);
    return { id: `t${i}`, kind: 'type', skill: 'times', fact: flip ? { a: k, op: '×', b: n, c: n * k } : { a: n, op: '×', b: k, c: n * k } };
  });
  const missing = ks()
    .filter((k) => k > 1)
    .slice(0, 5)
    .map((k, i): Question => ({ id: `m${i}`, kind: 'missing', skill: 'times', hide: n === k || r.chance(0.7) ? 'b' : 'a', fact: { a: n, op: '×', b: k, c: n * k } }));
  const divide = ks()
    .slice(0, 5)
    .map((k, i): Question => ({ id: `d${i}`, kind: 'type', skill: 'divide', fact: { a: n * k, op: '÷', b: n, c: k } }));
  return r.shuffle([...times, ...missing, ...divide]);
}

function tableSheetHtml(n: Table): string {
  const questions = tableQuestions(n);
  return `<article class="sheet-paper ws-page">
<header class="ws-head"><div><p class="ws-title">${tx('app.name')} 🐰</p><p class="ws-sub">${px('page.tt', { n })}</p></div>
<div class="ws-lines"><span>${tx('ws.name')} ____________________</span><span>${tx('ws.date')} ____________</span></div></header>
<div class="ws-grid">
${questions.map((q, i) => `<div class="ws-q"><span class="n">${i + 1}.</span><span>${questionHtml(q)}</span></div>`).join('\n')}
</div>
</article>
<article class="sheet-paper ws-answers"><p class="ws-title">${tx('ws.answers')}</p>
<section class="ws-key"><ol>${questions.map((q) => `<li>${esc(String(keyAnswer(q)))}</li>`).join('')}</ol></section>
</article>`;
}

/** "Practice online" opens the smallest level that has this table. */
export const tableLevel = (n: Table): LevelId => (n === 2 || n === 5 || n === 10 ? 11 : n <= 5 ? 12 : 13);

/** The times table chart comes right after this level's card. */
const GRID_AFTER: LevelId = 13;

/** Cards linking to each level's page (and the times table chart), grouped by mode. */
function levelCards(lang: Lang, root: string, skip?: PageId): string {
  const modes: Mode[] = ['plus', 'all'];
  return modes
    .map((mode) => {
      const items = PAGE_LEVELS.filter((l) => l.mode === mode && l.id !== skip)
        .map((l) => sheetCard(lang, root, l.id) + (l.id === GRID_AFTER && skip !== 'grid' ? sheetCard(lang, root, 'grid') : ''))
        .join('');
      return `<h2>${tx(`mode.${mode}.name` as MessageKey)}</h2><ul class="lv-list">${items}</ul>`;
    })
    .concat(tableCards(lang, root, skip), gradeCards(lang, root, skip))
    .join('\n');
}

/** The other sheets of one level's own group, for the foot of that level's page. */
function modeCards(lang: Lang, root: string, level: LevelId): string {
  const mode = levelOf(level).mode;
  const items = PAGE_LEVELS.filter((l) => l.mode === mode)
    .map((l) => (l.id === level ? '' : sheetCard(lang, root, l.id)) + (l.id === GRID_AFTER ? sheetCard(lang, root, 'grid') : ''))
    .join('');
  return `<h2>${tx(`mode.${mode}.name` as MessageKey)}</h2><ul class="lv-list">${items}</ul>`;
}

/** The link back to every sheet, under a page's own short list. */
const allLink = (lang: Lang, root: string) => `<p class="tt-all"><a href="${root}${dirOf(lang)}">${px('page.all')} →</a></p>`;

/** Cards linking to each grade's page. */
function gradeCards(lang: Lang, root: string, skip?: PageId): string {
  const items = GRADES.filter((n) => gradeId(n) !== skip)
    .map((n) => `<li><a href="${root}${dirOf(lang, gradeId(n))}"><b>${px('page.gr.h1', { grade: p(`page.gr.${n}` as PageKey) })}</b><span>${GRADE_EXAMPLE[n]}</span></a></li>`)
    .join('');
  return `<h2>${px('page.gr.h2')}</h2><ul class="lv-list">${items}</ul>`;
}

/** One card for any sheet's page. */
function sheetCard(lang: Lang, root: string, id: PageId): string {
  const href = `${root}${dirOf(lang, id)}`;
  if (id === 'grid') return `<li><a href="${href}"><b>${px('page.grid')}</b><span>${px('page.grid.tag')} · 7 × 8</span></a></li>`;
  if (isTable(id)) {
    const n = tableOf(id);
    return `<li><a href="${href}"><b>${px('page.tt', { n })}</b><span>${n} × 1 … ${n} × 10</span></a></li>`;
  }
  if (isGrade(id)) throw new Error('a grade is not a sheet');
  const l = LEVELS.find((x) => x.id === id)!;
  return `<li><a href="${href}"><b>${esc(topic(id))}</b><span>${tx(`level.${id}.name` as MessageKey)} · ${esc(l.example)}</span></a></li>`;
}

/** Cards linking to each single times table's page. */
function tableCards(lang: Lang, root: string, skip?: PageId): string {
  const items = TABLES.filter((n) => tableId(n) !== skip)
    .map((n) => sheetCard(lang, root, tableId(n)))
    .join('');
  return `<h2>${px('page.tt.h2')}</h2><ul class="lv-list">${items}</ul>`;
}

/** The 1–9 times table chart: rows × columns, with `blank[r][c]` marking the boxes left empty. */
export const GRID_SIZE = 9;
const GRID_SEED = 2000;

/**
 * Which boxes of the chart are empty: about half, with 3 to 7 in every row and column so each
 * line keeps a few answers to lean on. A fixed seed, so the page shows the same chart on every build.
 */
export function gridBlanks(seed = GRID_SEED): boolean[][] {
  const rng = makeRng(seed);
  const ok = (n: number) => n >= 3 && n <= GRID_SIZE - 2;
  const range = Array.from({ length: GRID_SIZE }, (_, i) => i);
  for (;;) {
    const blank = range.map(() => range.map(() => rng.chance(0.5)));
    if (range.every((i) => ok(blank[i].filter(Boolean).length) && ok(range.filter((j) => blank[j][i]).length))) return blank;
  }
}

function chartHtml(blank?: boolean[][]): string {
  const nums = Array.from({ length: GRID_SIZE }, (_, i) => i + 1);
  const head = `<tr><th class="corner">×</th>${nums.map((c) => `<th>${c}</th>`).join('')}</tr>`;
  const rows = nums.map((r) => `<tr><th>${r}</th>${nums.map((c) => (blank?.[r - 1][c - 1] ? '<td class="blank"></td>' : `<td>${r * c}</td>`)).join('')}</tr>`);
  return `<table class="ws-chart">${head}${rows.join('')}</table>`;
}

function gridSheetHtml(): string {
  return `<article class="sheet-paper ws-page">
<header class="ws-head"><div><p class="ws-title">${tx('app.name')} 🐰</p><p class="ws-sub">${px('page.grid')}</p></div>
<div class="ws-lines"><span>${tx('ws.name')} ____________________</span><span>${tx('ws.date')} ____________</span></div></header>
${chartHtml(gridBlanks())}
<p class="ws-how">${px('page.grid.how')}</p>
</article>
<article class="sheet-paper ws-answers"><p class="ws-title">${tx('ws.answers')}</p>
${chartHtml()}
</article>`;
}

const PAGE_CSS = `
body.page { height: auto; user-select: text; -webkit-user-select: text; touch-action: auto; overscroll-behavior: auto; }
.page-wrap { max-width: 860px; margin: 0 auto; padding: 16px 16px 48px; }
.page a { color: var(--ink); }
.page-top { display: flex; justify-content: space-between; align-items: center; gap: 8px 16px; flex-wrap: wrap; margin-bottom: 20px; }
.brand { font-family: var(--display); font-size: 24px; text-decoration: none; }
.langs { display: flex; flex-wrap: wrap; gap: 2px 12px; font-size: 15px; }
.langs a { color: var(--ink-soft); }
.langs a[aria-current] { color: var(--ink); font-weight: 700; text-decoration: none; }
.crumbs { font-size: 15px; color: var(--ink-soft); margin-bottom: 8px; }
.page h1 { font-family: var(--display); font-weight: 400; font-size: clamp(26px, 5vw, 38px); line-height: 1.25; margin: 0 0 12px; }
:root:is(:lang(zh), :lang(ja), :lang(ko)) :is(.page h1, .brand) { font-weight: 700; }
.lead { font-size: 19px; line-height: 1.5; max-width: 65ch; margin-bottom: 10px; }
.page-actions { display: flex; gap: 12px; flex-wrap: wrap; margin: 20px 0 24px; }
.page-actions .puffy { min-height: 52px; padding: 8px 22px; font-size: 19px; font-weight: 700; display: inline-flex; align-items: center; text-decoration: none; }
.page-actions .puffy.berry { color: #fff; }
.page h2 { font-size: 22px; margin: 28px 0 10px; }
.lv-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
.lv-list a { display: block; height: 100%; padding: 12px 16px; background: var(--card); border: var(--line) solid var(--ink); border-radius: var(--r-md); text-decoration: none; }
.lv-list b { display: block; font-size: 18px; line-height: 1.3; }
.lv-list span { font-size: 15px; color: var(--ink-soft); }
.fresh { font-size: 17px; margin-top: 20px; }
.page-foot { margin-top: 40px; font-size: 15px; color: var(--ink-soft); text-align: center; }
.page .ws-title { margin: 0; }
.ws-chart { border-collapse: collapse; margin: 8px auto 0; font-size: 22px; font-weight: 700; font-variant-numeric: tabular-nums; }
.ws-chart :is(th, td) { width: 2.4em; height: 2.4em; text-align: center; border: 2px solid #555; }
.ws-chart th { background: #FDE4EC; }
.ws-chart th.corner { background: #D9668A; color: #fff; }
.ws-answers .ws-chart td { color: #B0456A; }
.tt-note { font-size: 16px; text-align: center; opacity: 0.8; margin: 4px auto 8px; max-width: 60ch; }
.tt-tip { font-size: 17px; margin: 0 0 10px; }
.lv-list + .lead { margin-top: 18px; }
.tt-all { font-size: 18px; font-weight: 700; margin-top: 16px; }
.tt-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 6px 16px; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.ws-how { text-align: center; font-size: 16px; color: #555; margin-top: 14px; }
@media (max-width: 520px) { .ws-chart { font-size: 16px; } .ws-chart :is(th, td) { width: 2em; height: 2em; } }
@media print { .ws-chart :is(th, td) { width: 2.8em; height: 2.8em; } .ws-chart th, .ws-chart th.corner { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
`;

type Shell = { lang: Lang; level?: PageId; title: string; description: string; body: string; css: string[]; data: unknown[] };

function shell({ lang, level, title, description, body, css, data }: Shell): string {
  const dir = dirOf(lang, level);
  const root = '../'.repeat(dir.split('/').length - 1);
  const url = `${SITE}/${dir}`;
  const alternates = LANGS.map((l) => `<link rel="alternate" hreflang="${l.id}" href="${SITE}/${dirOf(l.id, level)}">`).join('\n');
  const langLinks = LANGS.map(
    (l) => `<a href="${root}${dirOf(l.id, level)}" lang="${l.id}" hreflang="${l.id}"${l.id === lang ? ' aria-current="page"' : ''}>${esc(l.name)}</a>`,
  ).join('');
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(plain(title))}</title>
<meta name="description" content="${esc(plain(description))}">
<link rel="canonical" href="${url}">
${alternates}
<link rel="alternate" hreflang="x-default" href="${SITE}/${dirOf('en', level)}">
<meta name="theme-color" content="#FFF7FA">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Bunny Math">
<meta property="og:title" content="${esc(plain(title))}">
<meta property="og:description" content="${esc(plain(description))}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${root}apple-touch-icon.png">
${css.map((f) => `<link rel="stylesheet" href="${root}${f}">`).join('\n')}
<style>${PAGE_CSS}</style>
${data.map((d) => `<script type="application/ld+json">${json(d)}</script>`).join('\n')}
</head>
<body class="page">
<div class="page-wrap">
<header class="page-top no-print"><a class="brand" href="${root}">${tx('app.name')} 🐰</a><nav class="langs" aria-label="${px('page.languages')}">${langLinks}</nav></header>
<main>
${body}
</main>
<footer class="page-foot no-print"><p>${px('page.footer')} <a href="${root}">${px('page.home')}</a></p></footer>
</div>
</body>
</html>
`;
}

function levelPage(lang: Lang, level: LevelId, css: string[]): Page {
  const dir = dirOf(lang, level);
  const root = '../'.repeat(dir.split('/').length - 1);
  const name = topic(level);
  const desc = p(`page.lv.${level}.desc` as PageKey);
  const h1 = p('page.h1', { topic: name });
  const code = encodeCode({ adventure: false, level, length: QUESTIONS, seed: seedFor(level) });
  const play = `${root}?code=${encodeURIComponent(code)}&amp;lang=${lang}`;
  const indexUrl = `${SITE}/${dirOf(lang)}`;
  const body = `<div class="no-print">
<nav class="crumbs"><a href="${root}${dirOf(lang)}">${px('page.all')}</a> › ${esc(name)}</nav>
<h1>${esc(h1)}</h1>
<p class="lead">${esc(desc)}</p>
<div class="page-actions"><button class="puffy berry" type="button" onclick="print()">${px('page.print')}</button><a class="puffy" href="${play}">${px('page.play')}</a></div>
</div>
${sheetHtml(level)}
<section class="no-print">
<p class="tt-note">${px('page.intro')}</p>
<p class="fresh">${px('page.fresh')}</p>
${modeCards(lang, root, level)}
${allLink(lang, root)}
</section>`;
  const data = [
    {
      '@context': 'https://schema.org',
      '@type': 'LearningResource',
      name: plain(h1),
      description: plain(desc),
      learningResourceType: 'Worksheet',
      educationalUse: 'Practice',
      // The plain-sums-only levels (21–22) are for the youngest.
      typicalAgeRange: levelOf(level).kinds ? '4-6' : '6-9',
      isAccessibleForFree: true,
      inLanguage: lang,
      url: `${SITE}/${dir}`,
      provider: { '@type': 'Organization', name: 'Bunny Math', url: `${SITE}/` },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: plain(p('page.all')), item: indexUrl },
        { '@type': 'ListItem', position: 2, name: plain(name), item: `${SITE}/${dir}` },
      ],
    },
  ];
  const title = p('page.title', { topic: name });
  const description = p('page.desc', { desc });
  return { path: `${dir}index.html`, html: shell({ lang, level, title, description, body, css, data }) };
}

/** The times table chart to fill in, with the full chart as its answer key. */
function gridPage(lang: Lang, css: string[]): Page {
  const dir = dirOf(lang, 'grid');
  const root = '../'.repeat(dir.split('/').length - 1);
  const name = p('page.grid');
  const desc = p('page.grid.desc');
  const h1 = p('page.h1', { topic: name });
  // "Practice online" opens the app at the times tables up to 10.
  const code = encodeCode({ adventure: false, level: GRID_AFTER, length: QUESTIONS, seed: seedFor(GRID_AFTER) });
  const play = `${root}?code=${encodeURIComponent(code)}&amp;lang=${lang}`;
  const indexUrl = `${SITE}/${dirOf(lang)}`;
  const body = `<div class="no-print">
<nav class="crumbs"><a href="${root}${dirOf(lang)}">${px('page.all')}</a> › ${esc(name)}</nav>
<h1>${esc(h1)}</h1>
<p class="lead">${esc(desc)}</p>
<div class="page-actions"><button class="puffy berry" type="button" onclick="print()">${px('page.print')}</button><a class="puffy" href="${play}">${px('page.play')}</a></div>
</div>
${gridSheetHtml()}
<section class="no-print">
<p class="tt-note">${px('page.grid.intro')}</p>
${tableCards(lang, root)}
${allLink(lang, root)}
</section>`;
  const data = [
    {
      '@context': 'https://schema.org',
      '@type': 'LearningResource',
      name: plain(h1),
      description: plain(desc),
      learningResourceType: 'Worksheet',
      educationalUse: 'Practice',
      typicalAgeRange: '6-9',
      isAccessibleForFree: true,
      inLanguage: lang,
      url: `${SITE}/${dir}`,
      provider: { '@type': 'Organization', name: 'Bunny Math', url: `${SITE}/` },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: plain(p('page.all')), item: indexUrl },
        { '@type': 'ListItem', position: 2, name: plain(name), item: `${SITE}/${dir}` },
      ],
    },
  ];
  const title = p('page.title', { topic: name });
  const description = `${desc}${/^(zh|ja)/.test(lang) ? '' : ' '}${p('page.grid.meta')}`;
  return { path: `${dir}index.html`, html: shell({ lang, level: 'grid', title, description, body, css, data }) };
}

/** One times table: a sheet of 20 questions, the table itself to look up, and a link to practice it in the app. */
function tablePage(lang: Lang, n: Table, css: string[]): Page {
  const id = tableId(n);
  const dir = dirOf(lang, id);
  const root = '../'.repeat(dir.split('/').length - 1);
  const name = p('page.tt', { n });
  const desc = p('page.tt.desc', { n });
  const h1 = p('page.h1', { topic: name });
  const level = tableLevel(n);
  const code = encodeCode({ adventure: false, level, length: QUESTIONS, seed: seedFor(level) });
  const play = `${root}?code=${encodeURIComponent(code)}&amp;lang=${lang}`;
  const indexUrl = `${SITE}/${dirOf(lang)}`;
  const steps = Array.from({ length: 5 }, (_, i) => n * (i + 1)).join(', ') + ' …';
  const body = `<div class="no-print">
<nav class="crumbs"><a href="${root}${dirOf(lang)}">${px('page.all')}</a> › ${esc(name)}</nav>
<h1>${esc(h1)}</h1>
<p class="lead">${esc(desc)}</p>
<div class="page-actions"><button class="puffy berry" type="button" onclick="print()">${px('page.print')}</button><a class="puffy" href="${play}">${px('page.play')}</a></div>
</div>
${tableSheetHtml(n)}
<section class="no-print">
<p class="tt-note">${px('page.tt.intro')}</p>
<h2>${px('page.tt.list', { n })}</h2>
<p class="tt-tip">${px('page.tt.tip', { n, steps })}</p>
<ol class="tt-list">${Array.from({ length: 10 }, (_, i) => `<li>${n} × ${i + 1} = ${n * (i + 1)}</li>`).join('')}</ol>
${tableCards(lang, root, id)}
${allLink(lang, root)}
</section>`;
  const data = [
    {
      '@context': 'https://schema.org',
      '@type': 'LearningResource',
      name: plain(h1),
      description: plain(desc),
      learningResourceType: 'Worksheet',
      educationalUse: 'Practice',
      typicalAgeRange: '6-9',
      isAccessibleForFree: true,
      inLanguage: lang,
      url: `${SITE}/${dir}`,
      provider: { '@type': 'Organization', name: 'Bunny Math', url: `${SITE}/` },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: plain(p('page.all')), item: indexUrl },
        { '@type': 'ListItem', position: 2, name: plain(name), item: `${SITE}/${dir}` },
      ],
    },
  ];
  const title = p('page.title', { topic: name });
  const description = p('page.desc', { desc });
  return { path: `${dir}index.html`, html: shell({ lang, level: id, title, description, body, css, data }) };
}

/** One school grade: the sheets that fit it, easiest first. */
function gradePage(lang: Lang, n: Grade, css: string[]): Page {
  const id = gradeId(n);
  const dir = dirOf(lang, id);
  const root = '../'.repeat(dir.split('/').length - 1);
  const grade = p(`page.gr.${n}` as PageKey);
  const h1 = p('page.gr.h1', { grade });
  const desc = p(`page.gr.${n}.desc` as PageKey);
  const body = `<nav class="crumbs"><a href="${root}${dirOf(lang)}">${px('page.all')}</a> › ${esc(grade)}</nav>
<h1>${esc(h1)}</h1>
<p class="lead">${esc(desc)}</p>
<ul class="lv-list">${gradeSheets(lang, n).map((s) => sheetCard(lang, root, s)).join('')}</ul>
<p class="lead">${px('page.gr.note')}</p>
${gradeCards(lang, root, id)}
${allLink(lang, root)}
<p class="fresh">${px('page.fresh')}</p>`;
  const indexUrl = `${SITE}/${dirOf(lang)}`;
  const data = [
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: plain(h1), description: plain(desc), inLanguage: lang, url: `${SITE}/${dir}` },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: plain(p('page.all')), item: indexUrl },
        { '@type': 'ListItem', position: 2, name: plain(grade), item: `${SITE}/${dir}` },
      ],
    },
  ];
  return { path: `${dir}index.html`, html: shell({ lang, level: id, title: p('page.gr.title', { grade }), description: desc, body, css, data }) };
}

function indexPage(lang: Lang, css: string[]): Page {
  const dir = dirOf(lang);
  const root = '../'.repeat(dir.split('/').length - 1);
  const body = `<h1>${px('page.index.h1')}</h1>
<p class="lead">${px('page.index.desc')}</p>
${levelCards(lang, root)}
<p class="fresh">${px('page.fresh')}</p>`;
  const data = [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: plain(p('page.index.h1')),
      description: plain(p('page.index.desc')),
      inLanguage: lang,
      url: `${SITE}/${dir}`,
    },
  ];
  return { path: `${dir}index.html`, html: shell({ lang, title: p('page.index.title'), description: p('page.index.desc'), body, css, data }) };
}

/**
 * Every worksheet page in every language. `css` is the app's built stylesheet(s), from the
 * site root (e.g. "assets/index-abc123.css"), so the printed sheet looks just like the app's.
 */
export function worksheetPages(css: string[]): Page[] {
  const before = getLang();
  try {
    return LANGS.flatMap(({ id }) => {
      activate(id);
      return [indexPage(id, css), ...PAGE_LEVELS.map((l) => levelPage(id, l.id, css)), gridPage(id, css), ...TABLES.map((n) => tablePage(id, n, css)), ...GRADES.map((n) => gradePage(id, n, css))];
    });
  } finally {
    activate(before);
  }
}

/** sitemap.xml: the app's home page and every worksheet page, each with its translations. */
export function sitemap(): string {
  const levels: (PageId | undefined)[] = [undefined, ...PAGE_LEVELS.map((l) => l.id), 'grid', ...TABLES.map(tableId), ...GRADES.map(gradeId)];
  const urls = levels.flatMap((level) =>
    LANGS.map((l) => {
      const alts = LANGS.map((a) => `    <xhtml:link rel="alternate" hreflang="${a.id}" href="${SITE}/${dirOf(a.id, level)}"/>`).join('\n');
      return `  <url>\n    <loc>${SITE}/${dirOf(l.id, level)}</loc>\n${alts}\n  </url>`;
    }),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>${SITE}/</loc>
  </url>
${urls.join('\n')}
</urlset>
`;
}
