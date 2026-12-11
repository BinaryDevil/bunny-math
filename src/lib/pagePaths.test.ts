import { describe, expect, it } from 'vitest';
import { LANGS } from '../i18n';
import { gameDir, langFromPath } from './pagePaths';

const ids = LANGS.map((l) => l.id);

describe('the game page for a language', () => {
  it('is the site root in English and a folder in the others', () => {
    expect(gameDir('en')).toBe('');
    expect(gameDir('zh-TW')).toBe('zh-tw/');
  });

  it('opens in its language', () => {
    expect(langFromPath('/fr/', ids)).toBe('fr');
    expect(langFromPath('/zh-tw/', ids)).toBe('zh-TW');
    expect(langFromPath('/zh-cn/index.html', ids)).toBe('zh-CN');
    for (const path of ['/', '/index.html', '/en/', '/xx/', '/fr/worksheets/', '/bunny-math/']) expect(langFromPath(path, ids), path).toBeNull();
  });
});
