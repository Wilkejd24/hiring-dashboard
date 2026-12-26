"use client";

import { useEffect, useRef, useState } from "react";
import { Ellipsis } from "@/components/icons/icons";
import { iconButton, menu, menuItem } from "@/components/controls/styles";

export type RowMenuItem = { label: string; onSelect: () => void; testId: string; disabled?: boolean };

/** A row's ⋯ menu: Enter or ↓ opens it on the first item, arrows move, Esc and an outside click close it. */
export function RowMenu({ label, items, testId }: { label: string; items: RowMenuItem[]; testId: string }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>("[role=menuitem]:not(:disabled)")?.focus();
    const onClick = (e: MouseEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  return (
    <div
      ref={wrapper}
      className="relative"
      onKeyDown={(e) => {
        if (!open) {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
          return;
        }
        if (e.key === "Escape" || e.key === "Tab") {
          if (e.key === "Escape") e.preventDefault();
          setOpen(false);
          button.current?.focus();
          return;
        }
        const all = Array.from(list.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)") ?? []);
        const i = all.indexOf(document.activeElement as HTMLElement);
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
        }
      }}
    >
      <button ref={button} type="button" className={iconButton({ variant: "ghost" })} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid={testId}>
        <Ellipsis size={18} />
        <span className="sr-only">{label}</span>
      </button>
      {open ? (
        <div ref={list} role="menu" aria-label={label} className={`absolute top-10 right-0 z-30 min-w-48 max-[759px]:top-12 ${menu}`}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={`${menuItem} whitespace-nowrap disabled:cursor-default disabled:opacity-50`}
              disabled={item.disabled}
              data-testid={item.testId}
              onClick={() => {
                setOpen(false);
                // Focus first, so a dialog the item opens returns it here.
                button.current?.focus();
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
