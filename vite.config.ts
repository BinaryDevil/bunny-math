import { defineConfig, type Plugin } from 'vitest/config';
import preact from '@preact/preset-vite';
import { homePages, sitemap, worksheetPages } from './src/pages/worksheets';

/** Writes the static worksheet pages, the game's page in each language and sitemap.xml next to the app (see src/pages/worksheets.ts). */
function worksheetSite(): Plugin {
  // The leaderboard server, where a printed page is counted (see usageScript). Unset: no count.
  let api: string | undefined;
  return {
    name: 'worksheet-pages',
    apply: 'build',
    // After Vite's own HTML step, so the built index.html is in the bundle.
    enforce: 'post',
    configResolved(config) {
      api = config.env.VITE_LEADERBOARD_URL;
    },
    generateBundle(_, bundle) {
      const css = Object.keys(bundle).filter((f) => f.endsWith('.css'));
      for (const { path, html } of worksheetPages(css, { api })) this.emitFile({ type: 'asset', fileName: path, source: html });
      // The game's page in every language (/fr/ and so on), made from the built index.html.
      const index = bundle['index.html'];
      if (index?.type !== 'asset') throw new Error('index.html is not built yet');
      for (const { path, html } of homePages(String(index.source))) {
        if (path === 'index.html') index.source = html;
        else this.emitFile({ type: 'asset', fileName: path, source: html });
      }
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap() });
    },
  };
}

// Relative base so the build works on GitHub Pages under any repo name.
export default defineConfig({
  base: './',
  plugins: [preact(), worksheetSite()],
  // Hand-me-down iPads stop at iPadOS 15 (iPad Air 2, mini 4), so keep the code loadable there.
  // Vite's default target (Safari 16.4) would leave newer syntax in that those Safaris can't parse.
  build: { target: ['es2020', 'safari15', 'ios15'] },
  // Other sessions keep copies of the repo under .claude/worktrees; don't run their tests.
  // The leaderboard server in worker/ has its own tests, run from that folder.
  test: { exclude: ['**/node_modules/**', '.claude/**', 'worker/**'] },
});
