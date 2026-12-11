import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function load(url?: string) {
  if (url) vi.stubEnv('VITE_LEADERBOARD_URL', url);
  const beacon = vi.fn(() => true);
  vi.stubGlobal('navigator', { ...navigator, sendBeacon: beacon });
  const { countUse } = await import('./usage');
  const { activate } = await import('../i18n');
  return { countUse, activate, beacon };
}

describe('countUse', () => {
  it('sends only the kind, the language and the level', async () => {
    const { countUse, activate, beacon } = await load('https://lb.test/');
    activate('zh-TW');
    countUse('quiz', 3);
    expect(beacon).toHaveBeenCalledWith('https://lb.test/events', JSON.stringify({ kind: 'quiz', lang: 'zh-TW', detail: '3' }));
  });

  it('sends nothing when the leaderboard server is off', async () => {
    const { countUse, beacon } = await load();
    countUse('print', 1);
    expect(beacon).not.toHaveBeenCalled();
  });
});
