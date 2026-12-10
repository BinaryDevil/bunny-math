// @vitest-environment happy-dom
/** The worksheet maker links to the times table chart page, in the language on screen. */
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { activate, LangContext, LANGS, t, type Lang } from '../i18n';
import { worksheetPages } from '../pages/worksheets';
import { Worksheet } from './Worksheet';

let root: HTMLElement;
afterEach(() => {
  act(() => render(null, root));
  root.remove();
  activate('en');
});

const paths = new Set(worksheetPages([]).map((p) => p.path));

describe('worksheet maker', () => {
  it.each(LANGS.map((l) => l.id as Lang))('%s links to the chart page in the same language', (lang) => {
    root = document.createElement('div');
    document.body.append(root);
    activate(lang);
    act(() =>
      render(
        <LangContext.Provider value={lang}>
          <Worksheet level={13} count={20} onBack={() => {}} />
        </LangContext.Provider>,
        root,
      ),
    );
    const link = root.querySelector<HTMLAnchorElement>('.print-bar a.chart-link')!;
    expect(link.textContent).toBe(t('ws.chart'));
    const href = link.getAttribute('href')!;
    expect(href).toMatch(/^\.\/.*times-table-fill-in\/$/);
    // It points at a page the build really writes.
    expect(paths.has(`${href.slice(2)}index.html`)).toBe(true);
  });
});
