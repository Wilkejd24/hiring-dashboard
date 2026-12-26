/** How old the numbers may be before moving between pages, or looking at the tab again, asks for new ones. */
export const STALE_AFTER_MS = 60_000;

/**
 * Story 19.8: when the menu reads its numbers, apart from how. One read at a time; asked for during one, it reads
 * once more afterwards. `read` never rejects.
 */
export function menuReading(read: (first: boolean) => Promise<void>, clock: () => number = () => Date.now()) {
  /** When the last read ended; 0 before the first. */
  let readAt = 0;
  let reading = false;
  let again = false;
  const now = async (first = false) => {
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    do {
      again = false;
      await read(first);
      first = false;
      readAt = clock();
    } while (again);
    reading = false;
  };
  return {
    /** An action: what it changed must be read. */
    now: () => now(),
    /** After the first page is up, unless something has asked already. */
    first: async () => {
      if (!readAt && !reading) await now(true);
    },
    /** Moving between pages, or looking at the tab again. */
    ifOld: async () => {
      if (readAt && !reading && clock() - readAt > STALE_AFTER_MS) await now();
    },
  };
}
