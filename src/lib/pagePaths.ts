import type { Lang } from '../i18n';

/** The times table chart to fill in. Never rename it: other sites and search results link to it. */
export const GRID_SLUG = 'times-table-fill-in';

/** The worksheet pages' folder for a language, from the site root, ending in "/". English has no language folder. */
export const worksheetDir = (lang: Lang) => `${lang === 'en' ? '' : `${lang.toLowerCase()}/`}worksheets/`;
