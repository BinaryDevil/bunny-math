import { useState } from 'preact/hooks';
import { useT } from '../i18n';
import { sounds } from '../lib/sound';
import { STICKERS } from '../lib/storage';
import { BackupDialog } from './Share';

/** The sticker book. Its top bar also holds the backup link for all of the child's progress. */
export function Stickers({ owned, backup, onBack }: { owned: string[]; backup: () => string; onBack: () => void }) {
  const t = useT();
  const [saving, setSaving] = useState<string | null>(null);
  return (
    <section class="screen">
      <header class="topbar">
        <button class="puffy icon-btn" aria-label={t('book.back')} onClick={onBack}>
          ◀
        </button>
        <span class="spacer" />
        <button class="puffy icon-btn" aria-label={t('backup.title')} onClick={() => { sounds.tap(); setSaving(backup()); }}>
          💾
        </button>
      </header>
      <div class="book-body">
        <h1 class="book-title">{t('book.title')}</h1>
        <p class="book-count">{t('book.count', { owned: owned.length, total: STICKERS.length })}</p>
        <div class="book">
          {STICKERS.map((s) =>
            owned.includes(s) ? (
              <div key={s} class="sticker" role="img" aria-label={t('book.sticker')}>
                {s}
              </div>
            ) : (
              <div key={s} class="sticker empty" role="img" aria-label={t('book.empty')}>
                ?
              </div>
            ),
          )}
        </div>
      </div>
      {saving && <BackupDialog link={saving} onClose={() => setSaving(null)} />}
    </section>
  );
}
