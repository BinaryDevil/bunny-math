import type { Lang } from '../i18n';

/** The times table chart to fill in. Never rename it: other sites and search results link to it. */
export const GRID_SLUG = 'times-table-fill-in';

/** The worksheet pages' folder for a language, from the site root, ending in "/". English has no language folder. */
export const worksheetDir = (lang: Lang) => `${lang === 'en' ? '' : `${lang.toLowerCase()}/`}worksheets/`;

/** The game's own page for a language, from the site root: "" for English (the site root), "fr/" for French. */
export const gameDir = (lang: Lang) => (lang === 'en' ? '' : `${lang.toLowerCase()}/`);

/** The language whose game page this address is (/fr/, /zh-tw/), if it is one. */
export function langFromPath(pathname: string, langs: readonly Lang[]): Lang | null {
  const m = /\/([a-z]{2}(?:-[a-z]{2})?)\/(?:index\.html)?$/i.exec(pathname);
  return (m && langs.find((l) => l !== 'en' && l.toLowerCase() === m[1].toLowerCase())) || null;
}
