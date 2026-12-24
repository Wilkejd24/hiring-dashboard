"use client";

import { useRef, useState, type ReactNode } from "react";

export type SwipeAction = { label: string; onAct: () => void; tone: "accent" | "neutral" | "soft" | "danger" };

const WIDTH = 96;
const TONE = {
  accent: "bg-accent text-on-accent",
  neutral: "bg-surface-sunken text-text",
  soft: "bg-accent-soft text-accent-soft-text",
  danger: "bg-danger-solid text-white",
};

/**
 * A list row swiped sideways for quick actions, as in the old receipt app: right shows `left`, left shows `right`.
 * Scrolling up and down is left alone, and a tap on an open row only closes it. Nothing is swipe-only: each row also
 * opens to the same actions.
 */
export function SwipeRow({ children, left = [], right = [] }: { children: ReactNode; left?: SwipeAction[]; right?: SwipeAction[] }) {
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number; base: number; mode: "none" | "across" | "down" } | null>(null);
  const moved = useRef(false);
  const maxLeft = left.length * WIDTH;
  const maxRight = right.length * WIDTH;

  function down(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY, base: x, mode: "none" };
    moved.current = false;
  }
  function move(e: React.PointerEvent) {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (s.mode === "none") {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      s.mode = Math.abs(dx) > Math.abs(dy) * 1.5 ? "across" : "down";
      if (s.mode === "across") {
        setDragging(true);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }
    }
    if (s.mode === "across") {
      moved.current = true;
      setX(Math.max(-maxRight, Math.min(maxLeft, s.base + dx)));
    }
  }
  function up() {
    const s = start.current;
    start.current = null;
    setDragging(false);
    if (s?.mode === "across") setX((now) => (now > WIDTH * 0.4 && maxLeft ? maxLeft : now < -WIDTH * 0.4 && maxRight ? -maxRight : 0));
  }
  /** The click that ends a drag does nothing; a tap on an open row closes it. */
  function click(e: React.MouseEvent) {
    if (!moved.current && x === 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (!moved.current) setX(0);
    moved.current = false;
  }

  const actions = (list: SwipeAction[], side: "left-0" | "right-0", shown: boolean) => (
    <div className={`absolute inset-y-0 ${side} flex ${shown ? "" : "invisible"}`} aria-hidden={!shown}>
      {list.map((a) => (
        <button
          key={a.label}
          type="button"
          tabIndex={shown ? 0 : -1}
          style={{ width: WIDTH }}
          className={`px-1 text-[13px] font-semibold leading-tight ${TONE[a.tone]}`}
          onClick={() => {
            setX(0);
            a.onAct();
          }}
        >
          {a.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="relative overflow-hidden">
      {actions(left, "left-0", x > 0)}
      {actions(right, "right-0", x < 0)}
      <div
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={click}
        onDragStart={(e) => e.preventDefault()}
        style={{ transform: x ? `translateX(${x}px)` : undefined, transition: dragging ? "none" : "transform 180ms ease-out", touchAction: "pan-y" }}
        className="relative bg-surface"
      >
        {children}
      </div>
    </div>
  );
}
