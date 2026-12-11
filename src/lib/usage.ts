/**
 * Counts how much Bunny Math gets used: rounds finished and sheets printed, per day (see POST
 * /events in worker/). A count names only its kind, the language and the level: nothing about the
 * child or the device, and it isn't kept on the device either. Off, like the leaderboard, when
 * VITE_LEADERBOARD_URL isn't set. A count that can't be sent (offline, blocked) is just dropped.
 */
import { getLang } from '../i18n';

const BASE = (import.meta.env.VITE_LEADERBOARD_URL as string | undefined)?.replace(/\/+$/, '') || '';

export type UsageKind = 'quiz' | 'adventure' | 'print';

export function countUse(kind: UsageKind, detail: string | number) {
  if (!BASE) return;
  const body = JSON.stringify({ kind, lang: getLang(), detail: String(detail) });
  const url = `${BASE}/events`;
  try {
    // A plain string goes as text/plain: no CORS preflight, and it still arrives if the page is closing.
    if (navigator.sendBeacon?.(url, body)) return;
  } catch {
    // Fall through to fetch.
  }
  try {
    fetch(url, { method: 'POST', body, keepalive: true, mode: 'no-cors' }).catch(() => {});
  } catch {
    // No way to send it: drop it.
  }
}
