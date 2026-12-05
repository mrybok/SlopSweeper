/** A game that reaches 59:59 is lost. */
export const TIME_LIMIT_MS = (59 * 60 + 59) * 1000;

/** Milliseconds as `mm:ss`, rounded down and capped at `59:59`. */
export function formatTime(ms: number): string {
  const capped = Math.min(Math.max(ms, 0), TIME_LIMIT_MS);
  const seconds = Math.floor(capped / 1000);
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}
