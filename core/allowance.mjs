// A librarian gets two searches per question. Small models tend to keep searching instead of
// answering, so the shelf counts for them. Each call from another site runs in a new frame, so
// the count is kept in the tab's session storage.

export const SEARCHES = 2;
/** Searches further apart than this belong to different questions. */
export const PAUSE_MS = 9000;
const KEY = "librarian-searches";

/**
 * Count a search and tell whether it may run.
 *
 * @param {{getItem: (key: string) => string | null, setItem: (key: string, value: string) => void} | null} store
 * @param {number} now
 * @returns {boolean}
 */
export function allowSearch(store, now) {
  if (!store) return true;
  let last = { at: 0, count: 0 };
  try {
    last = JSON.parse(store.getItem(KEY) ?? "null") ?? last;
  } catch {
    // An unreadable count starts again.
  }
  const count = now - last.at < PAUSE_MS ? last.count + 1 : 1;
  try {
    store.setItem(KEY, JSON.stringify({ at: now, count }));
  } catch {
    return true;
  }
  return count <= SEARCHES;
}
