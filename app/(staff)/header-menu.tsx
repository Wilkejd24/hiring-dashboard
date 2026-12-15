"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type HeaderNavItem = { href: string; label: string };

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled])";

/**
 * E07-REQ-95/98/99. One button, two looks: a ☰ menu below 760px (navigation,
 * name and app role, Sign out) and a "name ▾" menu from 760px up (app role and
 * Sign out; the navigation is inline in the header there). Focus stays inside
 * the open panel, Escape closes it and focus returns to the button.
 */
export function HeaderMenu({
  items,
  name,
  roleLabel,
  signOut,
}: {
  items: HeaderNavItem[];
  name: string;
  roleLabel: string;
  signOut: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
        return;
      }
      if (e.key !== "Tab" || !wrap.current) return;
      const els = [...wrap.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (els.length === 0) return;
      const first = els[0]!;
      const last = els[els.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (!wrap.current.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  return (
    <div ref={wrap} className="relative" data-testid="header-menu">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="header-menu-panel"
        data-testid="header-menu-button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-charcoal px-3 text-sm font-semibold hover:bg-alabaster min-[760px]:h-auto min-[760px]:py-1.5"
      >
        <span className="sr-only">Menu</span>
        <span aria-hidden="true" className="text-lg leading-none min-[760px]:hidden">
          ☰
        </span>
        <span aria-hidden="true" className="hidden min-[760px]:inline">
          {name} ▾
        </span>
      </button>
      <div
        id="header-menu-panel"
        hidden={!open}
        className="absolute right-0 top-full z-30 mt-2 w-[min(18rem,calc(100vw-2rem))] rounded-md border border-alabaster bg-white p-3 shadow-lg"
      >
        <ul className="mb-3 flex flex-col gap-1 border-b border-alabaster pb-3 min-[760px]:hidden">
          {items.map((item) => (
            <li key={item.href}>
              <Link href={item.href} onClick={() => setOpen(false)} className="block rounded-md px-2 py-3 text-sm font-semibold hover:bg-alabaster">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mb-3 px-2 text-sm">
          {name} ·{" "}
          <span data-testid="app-role" className="text-[13px] font-semibold">
            {roleLabel}
          </span>
        </p>
        <form action={signOut}>
          <button type="submit" className="w-full rounded-md border border-charcoal px-3 py-2.5 text-sm font-semibold hover:bg-alabaster">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
