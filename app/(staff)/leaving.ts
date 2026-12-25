"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { leavingOnPurpose } from "./kept-changes";

/**
 * Work someone has typed and not saved (E02-UX-56, story 19.29). The one place that asks before it is lost: a form says
 * what it holds with `useUnsavedGuard`, and everything that could lose it asks here.
 *
 * - A link: a click guard on the document. A form's own Cancel link carries `data-cancel` and closes at once.
 * - Code that changes the page (`router.push`, `router.back`): it calls `mayLeave` first.
 * - Escape on a dialog: `Dialog` (roles/ui.tsx) calls what `openedDialog` gave it. A form's own close button calls what
 *   `useUnsavedGuard` returned.
 * - The browser's Back and Forward: see "Back and Forward" below.
 * - Reload and closing the tab: the browser's own question.
 *
 * One press asks one question, however many forms are open.
 */

type Guard = { question: string; order: number; at: number };

const guards = new Set<Guard>();
let order = 0;
const SEVERAL = "Discard your unsaved changes?";

/** They said yes a moment ago: what that press sets off next (a step back, a reload by the router) doesn't ask again. */
let agreedAt = -Infinity;
const agreedWithin = (ms: number) => performance.now() - agreedAt < ms;

function ask(about: Iterable<Guard>): boolean {
  const questions = [...new Set([...about].map((g) => g.question))];
  if (questions.length === 0) return true;
  return window.confirm(questions.length === 1 ? questions[0] : SEVERAL);
}

/** Call before changing the page from code. False: they want to stay, so change nothing. */
export function mayLeave(): boolean {
  if (guards.size === 0) return true;
  if (!ask(guards)) return false;
  agreedAt = performance.now();
  return true;
}

/** Call before one form of a page is closed in favour of another: asks only about work under this question. */
export const mayDiscard = (question: string): boolean => ask([...guards].filter((g) => g.question === question));

/** Call as a dialog opens. What it gives asks about work begun in that dialog since, not about a form under it. */
export function openedDialog(): () => boolean {
  const since = order;
  return () => ask([...guards].filter((g) => g.order > since));
}

function onBeforeUnload(e: BeforeUnloadEvent) {
  // Reload after a failed save: the changes are kept on this device.
  if (leavingOnPurpose() || agreedWithin(15_000)) return;
  e.preventDefault();
  e.returnValue = SEVERAL;
}

/** Whether pressing this link would take the page away. A form's own Cancel (`data-cancel`) has said what it means. */
function leaves(link: HTMLAnchorElement, e: MouseEvent): boolean {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  if ("cancel" in link.dataset || (link.target && link.target !== "_self") || link.hasAttribute("download") || !/^https?:$/.test(link.protocol)) return false;
  const here = window.location;
  return !(link.hash && link.origin === here.origin && link.pathname === here.pathname && link.search === here.search);
}

function onClick(e: MouseEvent) {
  const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
  if (!link || e.defaultPrevented || !leaves(link, e) || mayLeave()) return;
  e.preventDefault();
  e.stopPropagation();
}

/** Something done on the page since they said yes: they are still here, so the answer no longer counts. */
const stillHere = () => void (agreedAt = -Infinity);
const TYPING = ["pointerdown", "keydown", "input"] as const;

function guard(question: string): () => void {
  const me: Guard = { question, order: ++order, at };
  if (guards.size === 0) {
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    for (const own of TYPING) window.addEventListener(own, stillHere, true);
    settled();
    scrolled = window.scrollY;
  }
  guards.add(me);
  return () => {
    guards.delete(me);
    if (guards.size > 0) return;
    window.removeEventListener("beforeunload", onBeforeUnload);
    document.removeEventListener("click", onClick, true);
    for (const own of TYPING) window.removeEventListener(own, stillHere, true);
  };
}

// --- Back and Forward ----------------------------------------------------------------

/**
 * The browser has already stepped to the other address when it says so (`popstate`), and no browser lets a page refuse
 * that. But the page on screen changes only when Next.js hears of it, and this hears first. So: ask at once. Yes: Next.js
 * hears the same event as ever. No: nobody else hears it, the browser is sent back the way it came, and that second event
 * is kept quiet too. No step is ever added to the history, and with nothing unsaved the event is only counted.
 *
 * Going back the way it came needs the direction and the distance: the place of each step in the history. The Navigation
 * API has it. In a browser without that API the place is written beside Next.js's own words in `history.state`, which
 * are left as they are.
 *
 * A step to a page the browser has to load again (after a reload) sends no `popstate`: there the browser's own question
 * asks. A few phones have none for that.
 */
type Navigation = EventTarget & { currentEntry: { index: number } | null };
const PLACE = "hdPlace";

/** Where in the history the page on screen is. */
let at = 0;
/** Its address, and how far down it is. */
let page = "";
let hash = "";
let scrolled = 0;
/** Sent back after a no, and not there yet. */
let returning: ReturnType<typeof setTimeout> | undefined;

const here = () => window.location.pathname + window.location.search;
const settled = () => {
  page = here();
  hash = window.location.hash;
};
const navigation = () => (window as unknown as { navigation?: Navigation }).navigation;

/** The place now, as `popstate` is heard. A step with no place written: a `#place` link on this page, else one back. */
function placeOf(state: unknown): number {
  const entry = navigation()?.currentEntry;
  if (entry) return entry.index;
  const written = (state as Record<string, unknown> | null)?.[PLACE];
  return typeof written === "number" ? written : here() === page ? at + 1 : at - 1;
}

/** Whether going to `to` takes unsaved work away: another page, or back over the step a viewer or a sheet opened on. */
function loses(to: number): Guard[] {
  if (here() !== page) return [...guards];
  return window.location.hash === hash ? [...guards].filter((g) => to < g.at) : [];
}

function arrived() {
  clearTimeout(returning);
  returning = undefined;
}

function onPopState(e: PopStateEvent) {
  const to = placeOf(e.state);
  if (returning !== undefined && to === at) {
    // Back where they were: for the rest of the page nothing has happened.
    e.stopImmediatePropagation();
    clearTimeout(returning);
    const back = () => window.scrollTo({ top: scrolled, behavior: "instant" });
    back();
    // The browser puts its own remembered place back just after this.
    returning = setTimeout(arrived, 100);
    requestAnimationFrame(() => (back(), requestAnimationFrame(back)));
    return;
  }
  const lost = guards.size === 0 || to === at || agreedWithin(1000) ? [] : loses(to);
  if (lost.length > 0 && !ask(lost)) {
    e.stopImmediatePropagation();
    clearTimeout(returning);
    returning = setTimeout(arrived, 1000);
    window.history.go(at - to);
    return;
  }
  if (lost.length > 0) agreedAt = performance.now();
  arrived();
  at = to;
  settled();
}

/** While being sent back the browser moves the page about: nobody else should remember that as someone's scrolling. */
function onScroll(e: Event) {
  if (returning === undefined) scrolled = window.scrollY;
  else if (e.target === document) e.stopImmediatePropagation();
}

function watchHistory() {
  const nav = navigation();
  if (nav) {
    at = nav.currentEntry?.index ?? 0;
    nav.addEventListener("currententrychange", (e) => {
      const type = (e as Event & { navigationType: string | null }).navigationType;
      // A traversal is `popstate`'s to count; this comes first.
      if (type === "traverse") return;
      at = nav.currentEntry?.index ?? at;
      settled();
    });
  } else {
    const { history } = window;
    const written = (history.state as Record<string, unknown> | null)?.[PLACE];
    at = typeof written === "number" ? written : 0;
    const placed = (data: unknown) => (data && typeof data === "object" ? { ...data, [PLACE]: at } : data);
    const push = history.pushState.bind(history);
    const replace = history.replaceState.bind(history);
    if (history.state) replace(placed(history.state), "");
    history.pushState = (data, title, url) => {
      at += 1;
      push(placed(data), title, url);
      settled();
    };
    history.replaceState = (data, title, url) => {
      replace(placed(data), title, url);
      settled();
    };
  }
  settled();
  // First in line: before Next.js and everything else that listens for these.
  window.addEventListener("popstate", onPopState, true);
  window.addEventListener("scroll", onScroll, true);
}

if (typeof window !== "undefined") watchHistory();

// --- For forms -----------------------------------------------------------------------

/**
 * While `dirty`, whatever would lose this work asks `question` first. Give `dirty` only what the person really changed
 * (`useChanged`, `useFormChanged`), and not while it is being sent. Returns the asking, for the form's own close button:
 * true when there is nothing to lose or they said yes.
 */
export function useUnsavedGuard(dirty: boolean, question: string): () => boolean {
  useEffect(() => (dirty ? guard(question) : undefined), [dirty, question]);
  return useCallback(() => !dirty || window.confirm(question), [dirty, question]);
}

/** Written the same way whatever the order of its keys, with an empty box the same as one never touched. */
function plain(value: unknown): string {
  if (value === undefined || value === null || value === "") return "";
  if (Array.isArray(value)) return value.length === 0 ? "" : `[${value.map(plain).join()}]`;
  if (typeof value !== "object") return JSON.stringify(value);
  const kept = Object.entries(value).flatMap(([key, v]) => (plain(v) === "" ? [] : `${key}:${plain(v)}`));
  return kept.length === 0 ? "" : `{${kept.sort().join()}}`;
}
const same = (a: unknown, b: unknown) => plain(a) === plain(b);

/** Whether the form's values differ from `saved`, or from what they were when it opened. */
export function useChanged(value: unknown, ...saved: [unknown?]): boolean {
  const [first] = useState(value);
  return !same(value, saved.length > 0 ? saved[0] : first);
}

const read = (form: HTMLFormElement) => JSON.stringify([...new FormData(form)].map(([name, v]) => [name, typeof v === "string" ? v : `${v.name}:${v.size}`]));

/** The same for a form whose boxes keep their own values: put `ref` and `onChange` on it. A new `saved` starts it over. */
export function useFormChanged(saved?: unknown): { ref: RefObject<HTMLFormElement | null>; changed: boolean; onChange: () => void } {
  const ref = useRef<HTMLFormElement>(null);
  const first = useRef<string | null>(null);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (!ref.current || (first.current !== null && !saved)) return;
    first.current = read(ref.current);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the boxes are read once they are on screen
    setChanged(false);
  }, [saved]);
  return { ref, changed, onChange: () => ref.current && setChanged(read(ref.current) !== first.current) };
}
