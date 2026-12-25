/**
 * Work someone has typed and not saved (E02-UX-56). `useUnsavedGuard` (roles/ui.tsx) asks before a link or the browser
 * leaves the page. Code that changes the page itself (`router.push`, `router.back`) is neither, so it asks here first.
 */
const unsaved = new Map<object, string>();

/** Returns what takes the question back. */
export function askBeforeLeaving(question: string): () => void {
  const me = {};
  unsaved.set(me, question);
  return () => void unsaved.delete(me);
}

/** Call before changing the page from code. False: they want to stay, so change nothing. */
export function mayLeave(): boolean {
  return [...new Set(unsaved.values())].every((question) => window.confirm(question));
}
