"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Ellipsis } from "@/components/icons/icons";
import { iconButton, menu as menuLook, menuItem, secondaryButton } from "@/components/controls/styles";
import { Dialog } from "@/components/dialogs/dialog";

export type MoreItem =
  | { kind: "action"; id: string; label: string; onSelect: () => void; testId?: string }
  | { kind: "link"; id: string; label: string; href: string; testId?: string }
  | { kind: "toggle"; id: string; label: string; checked: boolean; onSelect: () => void; testId?: string };

/**
 * E07-REQ-13, 14: ⋯ More. Rare tools in a menu; the danger group (Archive…,
 * Delete permanently…) sits last below a divider. Esc closes it and returns
 * focus to the button; arrow keys move between items (Component patterns: Menu).
 */
export function MoreMenu({
  items,
  danger,
  header,
  buttonRef,
  label = "More",
}: {
  items: MoreItem[];
  danger: MoreItem[];
  header?: ReactNode;
  /** Lets the owner of a dialog opened from the menu return focus to ⋯ More when it closes. */
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
  /** The button's and menu's name, where a page has several menus. */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const ownButton = useRef<HTMLButtonElement>(null);
  const button = buttonRef ?? ownButton;
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("[role=menuitem],[role=menuitemcheckbox]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open, button]);

  const itemClass = `${menuItem} focus:bg-surface-subtle`;
  const render = (item: MoreItem) =>
    item.kind === "toggle" ? (
      <button
        key={item.id}
        type="button"
        role="menuitemcheckbox"
        aria-checked={item.checked}
        className={`${itemClass} flex items-center justify-between gap-2`}
        data-testid={item.testId}
        onClick={() => {
          setOpen(false);
          item.onSelect();
        }}
      >
        {item.label}
        <span aria-hidden="true">{item.checked ? <Check size={16} /> : null}</span>
      </button>
    ) : item.kind === "link" ? (
      <a key={item.id} role="menuitem" href={item.href} className={itemClass} data-testid={item.testId} onClick={() => setOpen(false)}>
        {item.label}
      </a>
    ) : (
      <button
        key={item.id}
        type="button"
        role="menuitem"
        className={itemClass}
        data-testid={item.testId}
        onClick={() => {
          setOpen(false);
          item.onSelect();
        }}
      >
        {item.label}
      </button>
    );

  return (
    <div ref={wrapper} className="relative">
      <button
        ref={button}
        type="button"
        className={iconButton()}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        data-testid="more-menu-button"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Ellipsis size={18} />
        <span className="sr-only">{label}</span>
      </button>
      {open ? (
        <div
          ref={menu}
          role="menu"
          aria-label={label}
          data-testid="more-menu"
          className={`absolute top-11 right-0 z-30 max-h-[70vh] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto ${menuLook}`}
          onKeyDown={(e) => {
            if (e.key === "Tab") setOpen(false);
            const all = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem],[role=menuitemcheckbox]"));
            const i = all.indexOf(document.activeElement as HTMLElement);
            if (e.key === "ArrowDown") {
              e.preventDefault();
              all[(i + 1) % all.length]?.focus();
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              all[(i - 1 + all.length) % all.length]?.focus();
            }
          }}
        >
          {header}
          {items.map(render)}
          {danger.length > 0 ? (
            <>
              {items.length > 0 ? <hr className="my-1 border-divider" role="separator" data-testid="more-divider" /> : null}
              {danger.map(render)}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** A dialog that shows a server-rendered panel (records, committee links, other applications). */
export function PanelDialog({ open, onClose, title, testId, children }: { open: boolean; onClose: () => void; title: string; testId: string; children: ReactNode }) {
  return (
    <Dialog open={open} onClose={onClose} title={title} testId={testId}>
      {children}
      <div className="mt-4 flex justify-end">
        <button type="button" className={secondaryButton} onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
