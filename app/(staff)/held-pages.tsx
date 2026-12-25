"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { subscribePageChange } from "@/app/ui/page-change";
import { copyOf } from "./motion";

/**
 * Story 19.12: a menu page someone has been on shows at once when they go back to it. What is kept is a picture of it,
 * not its data: the page is asked for as ever, so every read, permission check and log line happens as before, and the
 * picture is taken away when the answer is on screen. In the picture, links work; anything else waits for the page.
 *
 * Kept in this tab's memory only, for five minutes, and dropped by anything that may change something (any request that
 * is not a read), by another person, and by a full load.
 */
const HELD = new Set([
  "/", "/today", "/roles", "/keep-in-mind", "/my-tasks", "/onboarding",
  "/receipts", "/receipts/mileage", "/receipts/spending", "/receipts/finance",
  "/communications", "/communications/calendar", "/communications/requests",
  "/settings",
]);
const KEEP_MS = 5 * 60 * 1000;
const UPDATING_AFTER_MS = 1000;
const GIVE_UP_MS = 15_000;
/** What a page still on its way draws. */
const LOADING = '[aria-busy="true"], .animate-pulse';

const pictures = new Map<string, { main: HTMLElement; at: number }>();
let owner: string | null = null;
/** Counts the drops, so a page read before one is never kept after it. */
let drops = 0;

function drop() {
  drops += 1;
  pictures.clear();
}

let watching = false;
/** Anything that is not a read may change what a picture shows: a save, a hand-in, signing out. */
function watchForChanges() {
  if (watching) return;
  watching = true;
  const reads = (method: string) => ["GET", "HEAD"].includes(method.toUpperCase());
  const fetch = window.fetch;
  window.fetch = (input, init) => {
    if (!reads(init?.method ?? (input instanceof Request ? input.method : "GET"))) drop();
    return fetch.call(window, input, init);
  };
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, ...rest: unknown[]) {
    if (!reads(method)) drop();
    return (open as (...args: unknown[]) => void).call(this, method, ...rest);
  } as typeof open;
}

/** A copy of the page as it looks: nothing finds it twice, and no file in it is asked for again. */
function pictureOf(main: HTMLElement) {
  // A plain block with the page's own classes and contents: there is only ever one `main`.
  const copy = document.createElement("div");
  copy.className = main.className;
  copy.append(...copyOf(main).childNodes);
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) {
    for (const name of ["id", "name", "data-testid", "data-guide", "aria-live", "role"]) el.removeAttribute(name);
    if (el.matches("a,button,input,select,textarea,summary,[tabindex]")) el.tabIndex = -1;
  }
  return copy;
}

export function HeldPages({ userId }: { userId: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const here = useRef(pathname);
  useEffect(() => {
    here.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (owner !== userId) drop();
    owner = userId;
    watchForChanges();
    let shown: { close: () => void } | null = null;
    /** When the page on screen was asked for: an old one is not kept longer for being looked at. */
    let read = { path: here.current, at: Date.now(), drops };

    const show = (to: string, held: { main: HTMLElement }) => {
      const root = document.querySelector<HTMLElement>("[data-staff]");
      const main = root?.querySelector("main");
      if (!root || !main) return;
      const from = here.current;
      const box = main.getBoundingClientRect();
      const bar = document.querySelector("header[data-frame]")?.getBoundingClientRect().bottom ?? 0;

      const over = document.createElement("div");
      over.dataset.held = to;
      over.ariaHidden = "true";
      over.className = "bg-bg";
      Object.assign(over.style, { position: "fixed", zIndex: "10", left: `${box.left}px`, width: `${box.width}px`, top: `${Math.max(0, bar)}px`, bottom: "0", overflowY: "auto" });
      over.append(held.main.cloneNode(true));
      const updating = document.createElement("p");
      updating.setAttribute("role", "status");
      updating.className = "fixed left-1/2 z-10 -translate-x-1/2 rounded-full border border-border bg-surface px-3 py-1 text-sm text-text-muted shadow-card";
      updating.style.top = `${Math.max(0, bar) + 8}px`;

      over.addEventListener("click", (event) => {
        event.preventDefault();
        const pressed = event.target as HTMLElement;
        const link = pressed.closest("a");
        const href = link?.getAttribute("href");
        if (link && href?.startsWith("/") && !link.target && !link.hasAttribute("download")) {
          close();
          router.push(href);
          return;
        }
        // It acts on what is shown, so it waits for the page: said on the thing pressed, not swallowed.
        const thing = pressed.closest<HTMLElement>("button,a,label,summary,input,select,textarea");
        if (thing && !thing.querySelector(".ui-working")) thing.insertAdjacentHTML("beforeend", '<span class="ui-working"></span>');
      });
      // Nothing can be typed into a picture, where it would be lost.
      over.addEventListener("mousedown", (event) => event.preventDefault());

      main.inert = true;
      root.append(over);
      const later = setTimeout(() => {
        updating.textContent = "Updating…";
        root.append(updating);
      }, UPDATING_AFTER_MS);

      let gone = false;
      const close = () => {
        if (gone) return;
        gone = true;
        clearTimeout(later);
        clearTimeout(tired);
        watch.disconnect();
        const scrolled = over.scrollTop;
        over.remove();
        updating.remove();
        main.inert = false;
        shown = null;
        if (scrolled && window.location.pathname === to) window.scrollTo({ top: scrolled, behavior: "instant" });
      };
      // The answer may be the page, or somewhere else (signed out, moved on): either way, what is real is shown.
      const arrived = () => {
        if (window.location.pathname === from) return;
        if (window.location.pathname !== to) pictures.delete(to);
        else if (main.querySelector(LOADING)) return;
        close();
      };
      const watch = new MutationObserver(arrived);
      watch.observe(root, { childList: true, subtree: true });
      // No answer: the picture does not stay as if it were current.
      const tired = setTimeout(() => {
        pictures.delete(to);
        close();
      }, GIVE_UP_MS);
      shown = { close };
    };

    const stop = subscribePageChange((change) => {
      const to = change.to;
      if (!to || to === here.current) return;
      shown?.close();
      const from = here.current;
      const main = document.querySelector<HTMLElement>("[data-staff] main");
      if (read.path !== from) read = { path: from, at: Date.now(), drops };
      if (main && HELD.has(from) && !window.location.search && !main.querySelector(LOADING) && read.drops === drops) {
        pictures.set(from, { main: pictureOf(main), at: read.at });
      }
      const held = pictures.get(to);
      if (held && Date.now() - held.at < KEEP_MS) show(to, held);
    });
    const arrivedAt = new MutationObserver(() => {
      if (read.path !== window.location.pathname) read = { path: window.location.pathname, at: Date.now(), drops };
    });
    arrivedAt.observe(document.querySelector("[data-staff]")!, { childList: true, subtree: true });
    const back = () => shown?.close();
    window.addEventListener("popstate", back);
    return () => {
      stop();
      arrivedAt.disconnect();
      window.removeEventListener("popstate", back);
      shown?.close();
    };
  }, [userId, router]);

  return null;
}
