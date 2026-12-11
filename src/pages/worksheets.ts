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
 *   /zh-tw/worksheets/winter-break/       Taiwan only: 15 days of winter break sheets for grades 1 to 3
 *
 * Each sheet uses a fixed seed, so a page shows the same questions on every build. Level, times
 * table and chart pages hold more sheets for a "New sheet" button (see SHEETS).
 * The page's words are in src/i18n/pages.ts, the sheet's in the app's own messages, and the
 * printed sheet uses the app's own styles.
 */
import { activate, format, getLang, LANGS, t, type Lang, type MessageKey, type Params } from '../i18n';
import { PAGE_MESSAGES, type PageKey } from '../i18n/pages';
import { encodeCode } from '../lib/codes';
import { gameDir, GRID_SLUG, worksheetDir } from '../lib/pagePaths';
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

/** A level's page, the times table chart's, a single table's, a grade's, or Taiwan's winter break pack. */
type PageId = LevelId | 'grid' | TableId | GradeId | 'winter' | 'teachers' | 'guide';

export type Page = { path: string; html: string };

const slugOf = (id: PageId) =>
  id === 'grid' ? GRID_SLUG : id === 'winter' ? WINTER_SLUG : id === 'teachers' ? TEACHERS_SLUG : id === 'guide' ? GUIDE_SLUG : isTable(id) ? tableSlug(tableOf(id)) : isGrade(id) ? gradeSlug(gradeOf(id)) : SLUGS[id]!;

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

/**
 * How many sheets a page holds. The first is the page itself, the same on every build (and what
 * search engines see); the others wait in <template>s for the "New sheet" button. After a print,
 * the page opens on the next sheet, so a parent who comes back gets new questions.
 */
export const SHEETS = 10;
/** The seed of a page's other sheets: far apart, so no two sheets of any page share one. */
const variantSeed = (seed: number, v: number) => seed + 10000 * v;

/** The first sheet, then the others in <template>s, and the script behind "New sheet". */
function sheetSet(make: (v: number) => string): string {
  const rest = Array.from({ length: SHEETS - 1 }, (_, i) => `<template data-sheet>${make(i + 1)}</template>`).join('\n');
  return `<div class="ws-set" data-sheets>
${make(0)}
</div>
${rest}
<script>${NEW_SHEET_SCRIPT}</script>`;
}

/**
 * Shows the button, swaps sheets on a tap, and remembers the printed one (per page, on this
 * device only) so the next visit opens on a new one. Without JavaScript the first sheet stays.
 */
const NEW_SHEET_SCRIPT = `(function(){var box=document.querySelector('[data-sheets]'),ts=document.querySelectorAll('template[data-sheet]'),btn=document.querySelector('[data-new-sheet]');if(!box||!btn||!ts.length)return;var first=box.innerHTML,n=ts.length+1,i=0,key='bunny-math:sheet:'+location.pathname;function show(k){i=(k%n+n)%n;box.innerHTML=i?ts[i-1].innerHTML:first}try{var last=localStorage.getItem(key);if(last!==null&&/^[0-9]+$/.test(last))show(+last+1)}catch(e){}btn.hidden=false;btn.addEventListener('click',function(){show(i+1)});addEventListener('beforeprint',function(){try{localStorage.setItem(key,String(i))}catch(e){}})})();`;

/** The "New sheet" button, hidden until the script above shows it. */
const newSheetButton = () => `<button class="puffy" type="button" data-new-sheet hidden>${px('page.new')}</button>`;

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

function sheetHtml(level: LevelId, v = 0): string {
  const [questions] = makeSheets(level, QUESTIONS, 1, variantSeed(seedFor(level), v));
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
export function tableQuestions(n: Table, v = 0): Question[] {
  const r = makeRng(variantSeed(3000 + n, v));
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

function tableSheetHtml(n: Table, v = 0): string {
  const questions = tableQuestions(n, v);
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
  if (isGrade(id) || id === 'winter' || id === 'teachers' || id === 'guide') throw new Error('not a single sheet');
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

function gridSheetHtml(v = 0): string {
  return `<article class="sheet-paper ws-page">
<header class="ws-head"><div><p class="ws-title">${tx('app.name')} 🐰</p><p class="ws-sub">${px('page.grid')}</p></div>
<div class="ws-lines"><span>${tx('ws.name')} ____________________</span><span>${tx('ws.date')} ____________</span></div></header>
${chartHtml(gridBlanks(variantSeed(GRID_SEED, v)))}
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
.page-actions [hidden] { display: none; }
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
.t-link { font-size: 17px; margin-top: 12px; }
.tt-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 6px 16px; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.ws-how { text-align: center; font-size: 16px; color: #555; margin-top: 14px; }
@media (max-width: 520px) { .ws-chart { font-size: 16px; } .ws-chart :is(th, td) { width: 2em; height: 2em; } }
@media print { .ws-chart :is(th, td) { width: 2.8em; height: 2.8em; } .ws-chart th, .ws-chart th.corner { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
`;

/**
 * Where a printed page is counted (POST /events on the leaderboard server), or '' for no count.
 * Set by worksheetPages for the pages it builds.
 */
let usageUrl = '';

/**
 * Counts a print of this page: only the page and its language, nothing about who printed it. Fires
 * on the page's print buttons and on the browser's own Print menu alike.
 */
function usageScript(lang: Lang, dir: string): string {
  if (!usageUrl) return '';
  const detail = dir.split('/').filter(Boolean).pop() ?? 'worksheets';
  const body = JSON.stringify({ kind: 'print-page', lang, detail });
  return `<script>addEventListener('beforeprint',function(){try{navigator.sendBeacon(${json(usageUrl)},${json(body)})}catch(e){}});</script>\n`;
}

/** `only`: the page exists in this one language, so it lists no translations and the other languages link to their own index. */
type Shell = { lang: Lang; level?: PageId; title: string; description: string; body: string; css: string[]; data: unknown[]; only?: boolean; head?: string };

function shell({ lang, level, title, description, body, css, data, only, head = '' }: Shell): string {
  const dir = dirOf(lang, level);
  const root = '../'.repeat(dir.split('/').length - 1);
  const url = `${SITE}/${dir}`;
  const alternates = only
    ? `<link rel="alternate" hreflang="${lang}" href="${url}">`
    : LANGS.map((l) => `<link rel="alternate" hreflang="${l.id}" href="${SITE}/${dirOf(l.id, level)}">`).join('\n') +
      `\n<link rel="alternate" hreflang="x-default" href="${SITE}/${dirOf('en', level)}">`;
  const langLinks = LANGS.map(
    (l) =>
      `<a href="${root}${dirOf(l.id, only && l.id !== lang ? undefined : level)}" lang="${l.id}" hreflang="${l.id}"${l.id === lang ? ' aria-current="page"' : ''}>${esc(l.name)}</a>`,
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
<meta name="theme-color" content="#FFF7FA">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Bunny Math">
<meta property="og:title" content="${esc(plain(title))}">
<meta property="og:description" content="${esc(plain(description))}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/${ogImage(lang)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${root}apple-touch-icon.png">
${css.map((f) => `<link rel="stylesheet" href="${root}${f}">`).join('\n')}
<style>${PAGE_CSS}</style>
${head}${usageScript(lang, dir)}${data.map((d) => `<script type="application/ld+json">${json(d)}</script>`).join('\n')}
</head>
<body class="page">
<div class="page-wrap">
<header class="page-top no-print"><a class="brand" href="${root}${gameDir(lang)}">${tx('app.name')} 🐰</a><nav class="langs" aria-label="${px('page.languages')}">${langLinks}</nav></header>
<main>
${body}
</main>
<footer class="page-foot no-print"><p>${px('page.footer')} <a href="${root}${gameDir(lang)}">${px('page.home')}</a></p></footer>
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
<div class="page-actions"><button class="puffy berry" type="button" onclick="print()">${px('page.print')}</button>${newSheetButton()}<a class="puffy" href="${play}">${px('page.play')}</a></div>
</div>
${sheetSet((v) => sheetHtml(level, v))}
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
<div class="page-actions"><button class="puffy berry" type="button" onclick="print()">${px('page.print')}</button>${newSheetButton()}<a class="puffy" href="${play}">${px('page.play')}</a></div>
</div>
${sheetSet(gridSheetHtml)}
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
<div class="page-actions"><button class="puffy berry" type="button" onclick="print()">${px('page.print')}</button>${newSheetButton()}<a class="puffy" href="${play}">${px('page.play')}</a></div>
</div>
${sheetSet((v) => tableSheetHtml(n, v))}
<section class="no-print">
<p class="tt-note">${px('page.tt.intro')}</p>
<h2>${px('page.tt.list', { n })}</h2>
<p class="tt-tip">${px('page.tt.tip', { n, steps })}</p>
<ol class="tt-list">${Array.from({ length: 10 }, (_, i) => `<li>${n} × ${i + 1} = ${n * (i + 1)}</li>`).join('')}</ol>
${guideLink(lang, root)}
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
${winterLink(lang, root)}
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

/**
 * Taiwan's winter break pack (寒假數學練習): 15 sheets per grade, one a day for the three weeks of
 * break, with all the answers at the end. Only in Traditional Chinese for now: Taiwan's break is
 * late January to mid February, and parents there search for 寒假作業 and 寒假數學練習.
 * Each grade's days go over last term first, then look ahead to the next.
 */
export const WINTER_SLUG = 'winter-break';
export const WINTER_LANGS: Lang[] = ['zh-TW'];
export const WINTER_DAYS = 15;
/** One sheet: a level's sums, or the times table chart to fill in. */
type WinterSheet = LevelId | 'grid';
export const WINTER_PLAN: Record<Grade, WinterSheet[]> = {
  1: [21, 21, 21, 21, 21, 22, 22, 22, 22, 22, 1, 1, 1, 1, 1],
  2: [3, 3, 3, 4, 4, 11, 11, 12, 12, 13, 13, 13, 13, 'grid', 13],
  3: [5, 5, 5, 6, 6, 6, 13, 13, 'grid', 14, 14, 14, 14, 14, 14],
};
/** Different sums every day, the same on every build. */
const winterSeed = (grade: Grade, day: number) => 5000 + grade * 100 + day;

const WINTER_TEXT = {
  title: '寒假數學練習題 一到三年級 – 每天一張，免費下載列印，附答案',
  h1: '寒假數學練習：一到三年級，每天一張',
  desc: '國小一到三年級的寒假數學作業：每個年級15張練習題，一天一張，有加減法、九九乘法和乘除法，免費下載列印，答案在最後。',
  lead: '寒假三週，每天一張、大約10分鐘。每個年級15張，先複習上學期，再預習下學期，答案都在最後。按一下就能把整個寒假的份量一次印好。',
  link: '❄️ 寒假數學練習：一到三年級，每天一張',
  grade: '{grade}寒假練習',
  day: '第{n}天',
  days: '第{from}–{to}天',
  print: '🖨️ 列印{grade}（15張＋答案）',
  peek: '先看看這15張',
  note: '孩子覺得太難或太簡單，也可以印上一個或下一個年級。',
} as const;
const wt = (key: keyof typeof WINTER_TEXT, params?: Params) => esc(format(WINTER_TEXT[key], params));

/** The one-line link to the pack, on the pages of the languages that have it. */
const winterLink = (lang: Lang, root: string) =>
  WINTER_LANGS.includes(lang) ? `<p class="wb-link"><a href="${root}${dirOf(lang, 'winter')}">${wt('link')} →</a></p>` : '';

const sheetName = (s: WinterSheet) => (s === 'grid' ? p('page.grid') : topic(s));

/** One day's sheet, and its answers for the key at the end of the pack. */
function winterDay(grade: Grade, day: number): { sheet: string; key: string } {
  const s = WINTER_PLAN[grade][day - 1];
  const seed = winterSeed(grade, day);
  const head = `<header class="ws-head"><div><p class="ws-title">${tx('app.name')} 🐰</p><p class="ws-sub">${wt('day', { n: day })} · ${esc(sheetName(s))}</p></div>
<div class="ws-lines"><span>${tx('ws.name')} ____________________</span><span>${tx('ws.date')} ____________</span></div></header>`;
  const keyHead = `<h3>${wt('day', { n: day })}</h3>`;
  if (s === 'grid') {
    return {
      sheet: `<article class="sheet-paper ws-page">${head}\n${chartHtml(gridBlanks(seed))}\n<p class="ws-how">${px('page.grid.how')}</p>\n</article>`,
      key: `<section class="ws-key">${keyHead}${chartHtml()}</section>`,
    };
  }
  const [questions] = makeSheets(s, QUESTIONS, 1, seed);
  return {
    sheet: `<article class="sheet-paper ws-page">${head}
<div class="ws-grid">
${questions.map((q, i) => `<div class="ws-q"><span class="n">${i + 1}.</span><span>${questionHtml(q)}</span></div>`).join('\n')}
</div>
</article>`,
    key: `<section class="ws-key">${keyHead}<ol>${questions.map((q) => `<li>${esc(String(keyAnswer(q)))}</li>`).join('')}</ol></section>`,
  };
}

/** Days in a row on the same sheet, for the short plan: "第1–5天：10以內加減法". */
function winterRuns(grade: Grade): string {
  const plan = WINTER_PLAN[grade];
  const runs: { from: number; to: number; s: WinterSheet }[] = [];
  plan.forEach((s, i) => {
    const last = runs[runs.length - 1];
    if (last && last.s === s) last.to = i + 1;
    else runs.push({ from: i + 1, to: i + 1, s });
  });
  return runs
    .map(({ from, to, s }) => `<li><b>${from === to ? wt('day', { n: from }) : wt('days', { from, to })}</b>${esc(sheetName(s))}</li>`)
    .join('');
}

function winterPack(grade: Grade): string {
  const id = gradeId(grade);
  const name = p(`page.gr.${grade}` as PageKey);
  const days = Array.from({ length: WINTER_DAYS }, (_, i) => winterDay(grade, i + 1));
  return `<section class="wb-grade" data-g="${id}">
<div class="no-print">
<h2>${wt('grade', { grade: name })}</h2>
<ol class="wb-plan">${winterRuns(grade)}</ol>
<div class="page-actions"><button class="puffy berry" type="button" onclick="wbPrint('${id}')">${wt('print', { grade: name })}</button></div>
</div>
<details class="wb-pack" id="wb-${id}"><summary class="no-print">${wt('peek')}</summary>
${days.map((d) => d.sheet).join('\n')}
<article class="sheet-paper ws-answers"><p class="ws-title">${tx('ws.answers')}</p>
${days.map((d) => d.key).join('\n')}
</article>
</details>
</section>`;
}

/** The print button opens its grade's pack and prints only that one; printing from the browser's menu prints the packs left open. */
const WINTER_HEAD = `<style>
.wb-link { font-size: 18px; font-weight: 700; margin: 4px 0 12px; }
.wb-grade { margin-top: 28px; }
.wb-grade h2 { margin-top: 0; }
.wb-plan { list-style: none; margin: 0; padding: 0; font-size: 17px; line-height: 1.7; }
.wb-plan b { display: inline-block; min-width: 6.5em; }
.wb-grade .page-actions { margin: 12px 0; }
.ws-key .ws-chart { font-size: 14px; margin: 0; }
.ws-key .ws-chart :is(th, td) { width: 2em; height: 2em; }
.wb-pack summary { cursor: pointer; font-size: 17px; color: var(--ink-soft); margin-bottom: 12px; }
@media print {
  .ws-key .ws-chart :is(th, td) { width: 2em; height: 2em; }
  body[data-pack="g1"] .wb-grade:not([data-g="g1"]), body[data-pack="g2"] .wb-grade:not([data-g="g2"]), body[data-pack="g3"] .wb-grade:not([data-g="g3"]) { display: none; }
  .wb-grade { margin: 0; }
  .wb-grade + .wb-grade .sheet-paper:first-of-type { break-before: page; }
}
</style>
<script>
function wbPrint(g) {
  var d = document.getElementById('wb-' + g), open = d.open;
  d.open = true;
  document.body.setAttribute('data-pack', g);
  addEventListener('afterprint', function () { d.open = open; document.body.removeAttribute('data-pack'); }, { once: true });
  print();
}
</script>
`;

function winterPage(lang: Lang, css: string[]): Page {
  const dir = dirOf(lang, 'winter');
  const root = '../'.repeat(dir.split('/').length - 1);
  const indexUrl = `${SITE}/${dirOf(lang)}`;
  const body = `<div class="no-print">
<nav class="crumbs"><a href="${root}${dirOf(lang)}">${px('page.all')}</a> › ${wt('h1')}</nav>
<h1>${wt('h1')}</h1>
<p class="lead">${wt('lead')}</p>
</div>
${GRADES.map(winterPack).join('\n')}
<section class="no-print">
<p class="fresh">${wt('note')}</p>
${gradeCards(lang, root)}
${allLink(lang, root)}
</section>`;
  const data = [
    {
      '@context': 'https://schema.org',
      '@type': 'LearningResource',
      name: WINTER_TEXT.h1,
      description: WINTER_TEXT.desc,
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
        { '@type': 'ListItem', position: 2, name: WINTER_TEXT.h1, item: `${SITE}/${dir}` },
      ],
    },
  ];
  return {
    path: `${dir}index.html`,
    html: shell({ lang, level: 'winter', title: WINTER_TEXT.title, description: WINTER_TEXT.desc, body, css, data, only: true, head: WINTER_HEAD }),
  };
}

export const TEACHERS_SLUG = 'for-teachers';

/** The one-line link to the teachers' page, at the foot of the worksheet index. */
const teachersLink = (lang: Lang, root: string) => `<p class="t-link"><a href="${root}${dirOf(lang, 'teachers')}">${px('page.t.link')} →</a></p>`;

/** How a class can use the game: no accounts, one share code for everyone, printed sets, and "Show me how". */
function teachersPage(lang: Lang, css: string[]): Page {
  const dir = dirOf(lang, 'teachers');
  const root = '../'.repeat(dir.split('/').length - 1);
  const indexUrl = `${SITE}/${dirOf(lang)}`;
  const part = (k: 'privacy' | 'code' | 'print' | 'help', params?: Params) =>
    `<h2>${px(`page.t.${k}.h` as PageKey)}</h2>\n<p class="lead">${px(`page.t.${k}` as PageKey, params)}</p>`;
  const body = `<nav class="crumbs"><a href="${root}${dirOf(lang)}">${px('page.all')}</a> › ${px('page.t.h1')}</nav>
<h1>${px('page.t.h1')}</h1>
<p class="lead">${px('page.t.lead')}</p>
<div class="page-actions"><a class="puffy berry" href="${root}${gameDir(lang)}">${px('page.home')}</a></div>
${part('privacy')}
${part('code')}
${part('print')}
${part('help', { showMe: t('quiz.showMe') })}
<section>
${gradeCards(lang, root)}
${allLink(lang, root)}
</section>`;
  const data = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: plain(p('page.t.h1')),
      description: plain(p('page.t.desc')),
      audience: { '@type': 'EducationalAudience', educationalRole: 'teacher' },
      inLanguage: lang,
      url: `${SITE}/${dir}`,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: plain(p('page.all')), item: indexUrl },
        { '@type': 'ListItem', position: 2, name: plain(p('page.t.h1')), item: `${SITE}/${dir}` },
      ],
    },
  ];
  return { path: `${dir}index.html`, html: shell({ lang, level: 'teachers', title: p('page.t.title'), description: p('page.t.desc'), body, css, data }) };
}

export const GUIDE_SLUG = 'learn-times-tables';

/** The one-line link to the parents' guide, on the index and every times table page. */
const guideLink = (lang: Lang, root: string) => `<p class="t-link"><a href="${root}${dirOf(lang, 'guide')}">${px('page.g.link')} →</a></p>`;

/** A short guide for parents on learning the times tables, leading into the table pages. */
function guidePage(lang: Lang, css: string[]): Page {
  const dir = dirOf(lang, 'guide');
  const root = '../'.repeat(dir.split('/').length - 1);
  const indexUrl = `${SITE}/${dirOf(lang)}`;
  const parts = ([1, 2, 3, 4, 5] as const)
    .map((i) => `<h2>${px(`page.g.${i}.h` as PageKey)}</h2>\n<p class="lead">${px(`page.g.${i}` as PageKey)}</p>`)
    .join('\n');
  const body = `<nav class="crumbs"><a href="${root}${dirOf(lang)}">${px('page.all')}</a> › ${px('page.g.h1')}</nav>
<article>
<h1>${px('page.g.h1')}</h1>
<p class="lead">${px('page.g.lead')}</p>
${parts}
</article>
<div class="page-actions"><a class="puffy berry" href="${root}${gameDir(lang)}">${px('page.home')}</a></div>
<section>
${tableCards(lang, root)}
<p class="tt-all"><a href="${root}${dirOf(lang, 'grid')}">${px('page.grid')} →</a></p>
${allLink(lang, root)}
</section>`;
  const data = [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: plain(p('page.g.h1')),
      description: plain(p('page.g.desc')),
      audience: { '@type': 'Audience', audienceType: 'parents' },
      inLanguage: lang,
      url: `${SITE}/${dir}`,
      publisher: { '@type': 'Organization', name: 'Bunny Math', url: `${SITE}/` },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: plain(p('page.all')), item: indexUrl },
        { '@type': 'ListItem', position: 2, name: plain(p('page.g.h1')), item: `${SITE}/${dir}` },
      ],
    },
  ];
  return { path: `${dir}index.html`, html: shell({ lang, level: 'guide', title: p('page.g.title'), description: p('page.g.desc'), body, css, data }) };
}

function indexPage(lang: Lang, css: string[]): Page {
  const dir = dirOf(lang);
  const root = '../'.repeat(dir.split('/').length - 1);
  const body = `<h1>${px('page.index.h1')}</h1>
<p class="lead">${px('page.index.desc')}</p>
${winterLink(lang, root)}
${levelCards(lang, root)}
<p class="fresh">${px('page.fresh')}</p>
${guideLink(lang, root)}
${teachersLink(lang, root)}`;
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

/** The link-preview picture for a language: og.png in English, og-fr.png and so on in the others. */
export const ogImage = (lang: Lang) => (lang === 'en' ? 'og.png' : `og-${lang.toLowerCase()}.png`);

/** The game's page in every language, for <link rel="alternate">: English at the site root, the others at /fr/ and so on. */
const gameAlternates = () =>
  LANGS.map((l) => `<link rel="alternate" hreflang="${l.id}" href="${SITE}/${gameDir(l.id)}">`).join('\n    ') +
  `\n    <link rel="alternate" hreflang="x-default" href="${SITE}/">`;

/** Replaces exactly one match, so a change to index.html that breaks a replacement fails the build. */
function swap(html: string, find: RegExp, to: string): string {
  const n = html.match(new RegExp(find.source, 'g'))?.length ?? 0;
  if (n !== 1) throw new Error(`index.html: expected one ${find}, found ${n}`);
  return html.replace(find, () => to);
}

/**
 * The game's own page in every language, made from the built index.html: the site root stays
 * English and lists its translations; /fr/, /zh-tw/ and so on are the same app with that
 * language's title, description and link preview, so search engines and shared links show it.
 * The app reads its language from that address (see langFromPath). `<base href="../">` makes the
 * page's links (scripts, icons, the worksheet pages) work from the site root, as in index.html.
 */
export function homePages(indexHtml: string): Page[] {
  const before = getLang();
  try {
    const alternates = gameAlternates();
    const canonical = /<link rel="canonical" href="[^"]*" \/>/;
    const root = swap(indexHtml, canonical, `${indexHtml.match(canonical)?.[0]}\n    ${alternates}`);
    const pages: Page[] = [{ path: 'index.html', html: root }];
    for (const { id: lang } of LANGS) {
      if (lang === 'en') continue;
      activate(lang);
      const url = `${SITE}/${gameDir(lang)}`;
      const name = plain(t('app.name'));
      const desc = esc(plain(p('home.desc')));
      let html = root;
      html = swap(html, /<html lang="en">/, `<html lang="${lang}">`);
      html = swap(html, /<head>/, '<head>\n    <base href="../" />');
      html = swap(html, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${desc}" />`);
      html = swap(html, /<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${esc(name)} 🐰" />`);
      html = swap(html, /<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${esc(plain(p('home.og')))}" />`);
      html = swap(html, /<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`);
      html = swap(html, /<meta property="og:image" content="[^"]*" \/>/, `<meta property="og:image" content="${SITE}/${ogImage(lang)}" />`);
      html = swap(html, /<meta property="og:image:alt" content="[^"]*" \/>/, `<meta property="og:image:alt" content="${esc(plain(p('home.alt')))}" />`);
      html = swap(html, /<meta name="apple-mobile-web-app-title" content="[^"]*" \/>/, `<meta name="apple-mobile-web-app-title" content="${esc(name)}" />`);
      html = swap(html, /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`);
      html = swap(html, /<title>[^<]*<\/title>/, `<title>${esc(plain(t('app.title')))}</title>`);
      html = swap(html, /"name": "Bunny Math"/, `"name": ${JSON.stringify(name)}`);
      html = swap(html, /"url": "[^"]*"/, `"url": "${url}"`);
      html = swap(html, /"description": "[^"]*"/, `"description": ${JSON.stringify(plain(p('home.desc')))}`);
      html = swap(
        html,
        /<noscript>[\s\S]*?<\/noscript>/,
        `<noscript>\n      <h1>${esc(name)} 🐰</h1>\n      <p>${desc}</p>\n      <p><a href="./${dirOf(lang)}">${px('page.all')}</a></p>\n    </noscript>`,
      );
      pages.push({ path: `${gameDir(lang)}index.html`, html });
    }
    return pages;
  } finally {
    activate(before);
  }
}

/**
 * Every worksheet page in every language. `css` is the app's built stylesheet(s), from the
 * site root (e.g. "assets/index-abc123.css"), so the printed sheet looks just like the app's.
 */
export function worksheetPages(css: string[], opts: { api?: string } = {}): Page[] {
  const before = getLang();
  usageUrl = opts.api ? `${opts.api.replace(/\/+$/, '')}/events` : '';
  try {
    return LANGS.flatMap(({ id }) => {
      activate(id);
      return [
        indexPage(id, css),
        ...PAGE_LEVELS.map((l) => levelPage(id, l.id, css)),
        gridPage(id, css),
        ...TABLES.map((n) => tablePage(id, n, css)),
        ...GRADES.map((n) => gradePage(id, n, css)),
        ...(WINTER_LANGS.includes(id) ? [winterPage(id, css)] : []),
        teachersPage(id, css),
        guidePage(id, css),
      ];
    });
  } finally {
    activate(before);
    usageUrl = '';
  }
}

/** sitemap.xml: the app's home page and every worksheet page, each with its translations. */
export function sitemap(): string {
  const levels: (PageId | undefined)[] = [undefined, ...PAGE_LEVELS.map((l) => l.id), 'grid', ...TABLES.map(tableId), ...GRADES.map(gradeId), 'teachers', 'guide'];
  const urls = levels.flatMap((level) =>
    LANGS.map((l) => {
      const alts = LANGS.map((a) => `    <xhtml:link rel="alternate" hreflang="${a.id}" href="${SITE}/${dirOf(a.id, level)}"/>`).join('\n');
      return `  <url>\n    <loc>${SITE}/${dirOf(l.id, level)}</loc>\n${alts}\n  </url>`;
    }),
  );
  const gameAlts = LANGS.map((a) => `    <xhtml:link rel="alternate" hreflang="${a.id}" href="${SITE}/${gameDir(a.id)}"/>`).join('\n');
  const games = LANGS.map((l) => `  <url>\n    <loc>${SITE}/${gameDir(l.id)}</loc>\n${gameAlts}\n  </url>`);
  for (const lang of WINTER_LANGS) urls.push(`  <url>\n    <loc>${SITE}/${dirOf(lang, 'winter')}</loc>\n  </url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${games.join('\n')}
${urls.join('\n')}
</urlset>
`;
}
