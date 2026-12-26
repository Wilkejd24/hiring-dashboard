"use client";

// The menu on a stage board column header: rename, add, move and remove that stage.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Ellipsis } from "@/components/icons/icons";
import { iconButton, menu as menuLook, menuItem } from "@/components/controls/styles";
import { MAX_STAGES } from "@/data/hiring/setup-text";

const menuItems = (menu: HTMLElement | null) => Array.from(menu?.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)") ?? []);

/** The ⋯ on a board column header. Fixed and in the body, so the board's scrolling doesn't clip it. */
export function ColumnMenu({
  stage,
  index,
  total,
  onChoose,
}: {
  stage: { id: string; name: string };
  index: number;
  total: number;
  onChoose: (item: "rename" | "add" | "left" | "right" | "remove") => void;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = button.current?.getBoundingClientRect();
    const m = menu.current;
    if (!open || !box || !m) return;
    const below = box.bottom + 4;
    m.style.top = `${below + m.offsetHeight <= window.innerHeight - 8 ? below : Math.max(8, box.top - 4 - m.offsetHeight)}px`;
    m.style.left = `${Math.max(8, box.right - m.offsetWidth)}px`;
    m.style.visibility = "visible";
    menuItems(m)[0]?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    // Scrolled or resized away: focus that was in the menu goes back to its button.
    const away = () => {
      if (menu.current?.contains(document.activeElement)) button.current?.focus({ preventScroll: true });
      setOpen(false);
    };
    const at = button.current?.getBoundingClientRect();
    const outside = (e: Event) => {
      const target = e.target as Node;
      if (menu.current?.contains(target) || button.current?.contains(target)) return;
      // A scroll that left the button where the menu was drawn (one still arriving from before it opened) is ignored.
      const now = button.current?.getBoundingClientRect();
      if (e.type === "scroll" && at && now && Math.abs(now.top - at.top) < 1 && Math.abs(now.left - at.left) < 1) return;
      away();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", outside, true);
    window.addEventListener("resize", away);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", away);
    };
  }, [open]);

  const items = [
    { key: "rename", label: "Rename", off: false },
    { key: "add", label: "Add stage after this", off: total >= MAX_STAGES },
    { key: "left", label: "Move left", off: index === 0 },
    { key: "right", label: "Move right", off: index === total - 1 },
    { key: "remove", label: "Remove…", off: total === 1 },
  ] as const;

  function keys(e: React.KeyboardEvent) {
    const all = menuItems(menu.current);
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : null;
    if (to !== null) {
      e.preventDefault();
      all[(to + all.length) % all.length]?.focus({ preventScroll: true });
    } else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      setOpen(false);
      button.current?.focus({ preventScroll: true });
    }
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`${iconButton({ variant: "ghost" })} shrink-0`}
        aria-label={`${stage.name} stage`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-stage-menu={stage.id}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Ellipsis size={18} />
      </button>
      {open
        ? createPortal(
            <div ref={menu} role="menu" aria-label={`${stage.name} stage`} data-testid="column-menu" className={`fixed invisible z-40 w-56 ${menuLook}`} onKeyDown={keys}>
              {items.map((item) => (
                <div key={item.key} role="none">
                  {item.key === "remove" ? <hr role="separator" className="my-1 border-divider" /> : null}
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    disabled={item.off}
                    className={`${menuItem} focus:bg-surface-subtle disabled:opacity-50 ${item.key === "remove" ? "text-danger-text!" : ""}`}
                    onClick={() => {
                      setOpen(false);
                      button.current?.focus({ preventScroll: true });
                      onChoose(item.key);
                    }}
                  >
                    {item.label}
                  </button>
                </div>
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
