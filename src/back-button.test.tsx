// @vitest-environment happy-dom
/**
 * The browser's back button inside the app: the real <App>, with a small stand-in for the
 * browser's history, so a back press is what a browser does: step back one entry, then popstate.
 */
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { activate } from './i18n';

const KEY = 'bunny-math:v1';
let root: HTMLElement;
/** The session history: entries' states, and where the browser is in them. */
let entries: unknown[];
let at: number;

function fakeHistory() {
  entries = [null];
  at = 0;
  vi.spyOn(history, 'state', 'get').mockImplementation(() => entries[at]);
  vi.spyOn(history, 'pushState').mockImplementation((state) => {
    entries = [...entries.slice(0, at + 1), state];
    at++;
  });
  vi.spyOn(history, 'replaceState').mockImplementation((state) => {
    entries[at] = state;
  });
  vi.spyOn(history, 'back').mockImplementation(() => {
    if (at === 0) return;
    at--;
    queueMicrotask(() => dispatchEvent(new PopStateEvent('popstate', { state: entries[at] })));
  });
}

/** The user presses back. False if that would leave the site. */
async function pressBack() {
  if (at === 0) return false;
  await act(async () => {
    history.back();
    await Promise.resolve();
    await Promise.resolve();
  });
  return true;
}

const flush = () => act(async () => {
  await Promise.resolve();
  await Promise.resolve();
});
const click = (el: Element | null) => act(() => (el as HTMLElement).click());
const byText = (text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent!.includes(text)) ?? null;
const onHome = () => !!root.querySelector('.adv-row');
const dialog = () => root.querySelector('[role="alertdialog"]');

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(KEY, JSON.stringify({ mode: 'plus', lang: 'en' }));
  fakeHistory();
  root = document.createElement('div');
  document.body.append(root);
  act(() => render(<App />, root));
});
afterEach(() => {
  act(() => render(null, root));
  root.remove();
  activate('en');
  vi.restoreAllMocks();
});

describe('back button', () => {
  it('on Home, leaves the site as usual', async () => {
    await flush();
    expect(onHome()).toBe(true);
    expect(at).toBe(0);
  });

  it('in a quiz, asks "Stop the quiz?" and stays; a second back stops', async () => {
    await click(root.querySelector('.start'));
    await flush();
    expect(at).toBe(1);
    expect(await pressBack()).toBe(true);
    expect(dialog()?.textContent).toContain('Stop the quiz?');
    expect(onHome()).toBe(false);
    // Still one entry of ours, so the next back stays in the app too.
    expect(at).toBe(1);
    await pressBack();
    await flush();
    expect(onHome()).toBe(true);
    expect(at).toBe(0);
  });

  it('"Keep going" after a back press carries on with the quiz', async () => {
    await click(root.querySelector('.start'));
    await flush();
    await pressBack();
    await click(byText('Keep going'));
    expect(dialog()).toBeNull();
    expect(root.querySelector('.quiz, .screen')).not.toBeNull();
    expect(onHome()).toBe(false);
  });

  it('stopping with the app\'s own button drops the entry, so the next back leaves the site', async () => {
    await click(root.querySelector('.start'));
    await flush();
    await pressBack();
    await click(byText('Stop'));
    await flush();
    expect(onHome()).toBe(true);
    expect(at).toBe(0);
  });

  it('from the sticker book, goes back Home', async () => {
    await click(root.querySelector('[aria-label="Sticker book"], [aria-label*="ticker"]'));
    await flush();
    expect(onHome()).toBe(false);
    expect(at).toBe(1);
    await pressBack();
    await flush();
    expect(onHome()).toBe(true);
    expect(at).toBe(0);
  });

  it('before an Adventure starts, goes back Home', async () => {
    await click(root.querySelector('.adv-switch'));
    await click(root.querySelector('.start'));
    await flush();
    expect(onHome()).toBe(false);
    await pressBack();
    await flush();
    expect(onHome()).toBe(true);
    expect(at).toBe(0);
  });

  it('during an Adventure, asks "Leave the adventure?" first', async () => {
    await click(root.querySelector('.adv-switch'));
    await click(root.querySelector('.start'));
    await flush();
    // Past the intro, to the first question.
    await click(root.querySelector('.start'));
    await flush();
    await pressBack();
    expect(dialog()?.textContent).toContain('Leave the adventure?');
    expect(at).toBe(1);
  });

  it('after a reload away from Home, drops the leftover entry', async () => {
    act(() => render(null, root));
    entries = [null, { bunny: 1 }];
    at = 1;
    act(() => render(<App />, root));
    await flush();
    expect(onHome()).toBe(true);
    expect(at).toBe(0);
  });
});
