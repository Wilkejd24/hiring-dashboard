"use client";

// The Move ▾ menu of an active application.

import { useEffect, useRef, useState } from "react";
import type { Stage } from "@/data/hiring/setup-definition";
import { openProfileDialog } from "@/components/candidate/profile-dialogs";
import { menu as menuLook, menuItem, primaryButton } from "@/components/controls/styles";
import { moves, type Candidate, type Move } from "@/components/candidate/move-wording";
import { ReasonDialog, type TellInfo } from "@/components/candidate/reason-dialog";

/**
 * E02-UX-65, 66: Move ▾ for an active application: the role's stages (the
 * current one shown, not selectable), then the end items.
 */
export function MoveMenu({
  candidate,
  stages,
  currentStageId,
  defaultOpen = false,
  tell,
  visible = true,
  onFlow,
}: {
  candidate: Candidate;
  stages: Stage[];
  currentStageId: string;
  /** E07-REQ-17: open=move opens the menu on load. */
  defaultOpen?: boolean;
  /** Story 13: lets Decline tell the candidate in the same dialog. */
  tell?: TellInfo;
  /** False once the application has ended: only a decline-and-tell still in progress keeps the dialog alive. */
  visible?: boolean;
  /** True while a decline is being saved and its message sent, so the parent keeps this mounted. */
  onFlow?: (active: boolean) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [move, setMove] = useState<Move | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const m = moves(candidate);

  // Closes on Esc or an outside click; focus starts on the first item (Component patterns: Menu).
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("[role=menuitem]:not([aria-disabled=true])")?.focus();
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
  }, [open]);

  const choose = (next: Move) => {
    setOpen(false);
    setMove(next);
  };
  const item = `${menuItem} focus:bg-surface-subtle`;
  const label = "eyebrow px-3 py-1";

  return (
    <div ref={wrapper} className="relative max-[759px]:flex-1">
      <button
        ref={button}
        type="button"
        hidden={!visible}
        className={`${primaryButton} max-[759px]:w-full`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        Move ▾
      </button>
      {open && visible ? (
        <div
          ref={menu}
          role="menu"
          aria-label="Move"
          className={`absolute top-11 right-0 z-30 max-h-[70vh] w-64 overflow-y-auto max-[759px]:top-auto max-[759px]:right-auto max-[759px]:bottom-full max-[759px]:left-0 max-[759px]:mb-2 ${menuLook}`}
          onKeyDown={(e) => {
            const all = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]:not([aria-disabled=true])"));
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
          <div role="group" aria-labelledby="move-to-stage">
            <div id="move-to-stage" className={label}>
              Move to stage
            </div>
            {stages.map((s) =>
              s.id === currentStageId ? (
                <div key={s.id} role="menuitem" aria-disabled="true" className={`${item} cursor-default text-text-muted hover:bg-transparent`}>
                  {s.name} · current
                </div>
              ) : (
                <button
                  key={s.id}
                  type="button"
                  role="menuitem"
                  className={item}
                  onClick={() => {
                    const here = stages.findIndex((x) => x.id === currentStageId);
                    choose(m.stage(s, here >= 0 && here < stages.indexOf(s)));
                  }}
                >
                  {s.name}
                </button>
              ),
            )}
          </div>
          <hr className="my-1 border-divider" />
          <div role="group" aria-labelledby="end-application">
            <div id="end-application" className={label}>
              End application
            </div>
            <button type="button" role="menuitem" className={item} onClick={() => choose(m.decline)}>
              Decline…
            </button>
            <button type="button" role="menuitem" className={item} onClick={() => choose(m.withdrew)}>
              Withdrew…
            </button>
            <button type="button" role="menuitem" className={item} onClick={() => {
                // Story 8.1: Record hire has its own dialog (start date, close this role), kept in the profile header.
                setOpen(false);
                openProfileDialog("hire");
              }}>
              Record hire…
            </button>
          </div>
        </div>
      ) : null}
      <ReasonDialog
        key={move ? `${move.kind}:${move.stageId ?? ""}` : "none"}
        move={move}
        candidate={candidate}
        tell={tell}
        onFlow={onFlow}
        onClose={() => {
          setMove(null);
          onFlow?.(false);
          button.current?.focus();
        }}
      />
    </div>
  );
}
