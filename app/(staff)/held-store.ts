/**
 * Story 19.12: the pictures of pages been on. In this tab's memory only. Each is let go of five minutes after its page
 * was read, also when the tab just sits there: a picture can show names.
 */
export const KEEP_MS = 5 * 60 * 1000;

export type Picture = {
  page: HTMLElement;
  /** The module's colors as they were. */
  colors: (readonly [string, string])[];
  dark: boolean;
};

const held = new Map<string, { picture: Picture; timer: ReturnType<typeof setTimeout> }>();
/** Counts the drops, so a page read before one is never kept after it. */
let drops = 0;

export const dropCount = () => drops;
export const heldCount = () => held.size;

export function forget(path: string) {
  const entry = held.get(path);
  if (!entry) return;
  clearTimeout(entry.timer);
  entry.picture.page.replaceChildren();
  held.delete(path);
}

export function drop() {
  drops += 1;
  for (const path of [...held.keys()]) forget(path);
}

/** `readAt`: when the page was asked for. Looking at it again does not make it newer. */
export function keep(path: string, picture: Picture, readAt: number) {
  forget(path);
  const left = readAt + KEEP_MS - Date.now();
  if (left > 0) held.set(path, { picture, timer: setTimeout(() => forget(path), left) });
}

export const pictureFor = (path: string) => held.get(path)?.picture;

/** The page a picture is up for, so the frame can wear its colors before the address changes. */
let previewing: string | null = null;
const watching = new Set<() => void>();

export function preview(path: string | null) {
  previewing = path;
  watching.forEach((tell) => tell());
}

export const previewed = () => previewing;

export function subscribePreview(tell: () => void) {
  watching.add(tell);
  return () => void watching.delete(tell);
}
