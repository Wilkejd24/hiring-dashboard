"use client";

import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Ellipsis } from "@/app/ui/icons";
import { iconButton, menu as menuLook, menuItem } from "@/app/ui/styles";
import type { RowActionKey } from "@/src/hiring/row-actions";
import { setArchivedAction } from "../actions";
import { announceSaved, textButton } from "../ui";
import type { StageOption } from "./move-to-dialog";

/**
 * Story 17.3: the ⋯ menu on a candidate's list row and board card. The dialogs
 * live once, outside the rows, so they stay up when a row moves or is filtered
 * away; their code and data are fetched only when an item is chosen.
 */

export type RowPerson = {
  id: string;
  name: string;
  hasEmail: boolean;
  stageId: string;
  stageText: string;
  setupVersion: number;
  actions: RowActionKey[];
};

const LABELS: Record<RowActionKey, string> = {
  message: "Message",
  note: "Add note",
  interview: "Schedule interview",
  move: "Move to stage",
  resume: "View resume",
  decline: "Decline…",
  remove: "Remove…",
};

const RowDialogs = dynamic(() => import("./row-dialogs").then((m) => m.RowDialogs));

type Open = (person: RowPerson, action: RowActionKey, opener?: HTMLElement | null) => void;
const OpenContext = createContext<Open>(() => {});
export const useRowActions = () => useContext(OpenContext);

export function RowActionsProvider({
  roleId,
  versionStages,
  currentVersion,
  children,
}: {
  roleId: string;
  versionStages: Record<number, StageOption[]>;
  currentVersion: number;
  children: React.ReactNode;
}) {
  const [chosen, setChosen] = useState<{ person: RowPerson; action: RowActionKey; seq: number } | null>(null);
  const [archived, setArchived] = useState<{ id: string; name: string } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const seq = useRef(0);
  const open = useCallback<Open>((person, action, from = null) => {
    opener.current = from;
    seq.current += 1;
    setArchived(null);
    setChosen({ person, action, seq: seq.current });
  }, []);
  const close = () => setChosen(null);
  // Back to the ⋯ button that opened it, if its row is still there. After the dialog has left the page: while a
  // modal is up (a save can hold its removal back), nothing behind it can take focus.
  useEffect(() => {
    if (chosen || !opener.current) return;
    if (opener.current.isConnected) opener.current.focus({ preventScroll: true });
    opener.current = null;
  }, [chosen]);
  return (
    <OpenContext value={open}>
      {children}
      {chosen ? (
        <RowDialogs
          key={chosen.seq}
          roleId={roleId}
          person={chosen.person}
          action={chosen.action}
          stages={versionStages[chosen.person.setupVersion] ?? []}
          currentVersion={currentVersion}
          onClose={close}
          onArchived={() => setArchived({ id: chosen.person.id, name: chosen.person.name })}
        />
      ) : null}
      {archived ? <UndoArchive key={archived.id} {...archived} onDone={() => setArchived(null)} /> : null}
    </OpenContext>
  );
}

/** "Added by mistake" can be taken back at once; it stays until used or closed. */
function UndoArchive({ id, name, onDone }: { id: string; name: string; onDone: () => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => button.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  function undo() {
    setError(null);
    start(async () => {
      const result = await setArchivedAction(id, false).catch(() => null);
      if (!result?.ok) {
        setError(result?.error.message ?? "Couldn't undo. Check your connection and try again.");
        return;
      }
      announceSaved(`${name} is back.`);
      onDone();
    });
  }
  return (
    <div className="fixed inset-x-0 z-40 flex justify-center px-4" style={{ bottom: "calc(1.5rem + var(--tabbar-h))" }}>
      <div role="status" className="flex flex-wrap items-center gap-2 rounded-(--radius-lg) border border-border bg-surface py-1.5 pr-1.5 pl-4 text-sm shadow-pop" data-testid="undo-archive">
        <span>{error ?? `${name} archived.`}</span>
        <button ref={button} type="button" className={`${textButton} min-h-11`} disabled={pending} onClick={undo}>
          {pending ? "Undoing…" : "Undo"}
        </button>
        <button type="button" className={`${textButton} min-h-11 font-normal`} onClick={onDone}>
          Dismiss
        </button>
      </div>
    </div>
  );
}

const items = (menu: HTMLElement | null) => Array.from(menu?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []);

export function CandidateActions({
  person,
  onChoose,
}: {
  person: RowPerson;
  /** Lets the board take an item itself; true when it did. */
  onChoose?: (action: RowActionKey) => boolean;
}) {
  const openDialog = useRowActions();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  // Beside the button, above it when there is no room below. Fixed and in the body, so no table or column clips it.
  useLayoutEffect(() => {
    const box = button.current?.getBoundingClientRect();
    const m = menu.current;
    if (!open || !box || !m) return;
    const below = box.bottom + 4;
    m.style.top = `${below + m.offsetHeight <= window.innerHeight - 8 ? below : Math.max(8, box.top - 4 - m.offsetHeight)}px`;
    m.style.left = `${Math.max(8, box.right - m.offsetWidth)}px`;
    m.style.visibility = "visible";
    items(m)[0]?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const target = e.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    const away = () => setOpen(false);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", outside, true);
    window.addEventListener("resize", away);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", away);
    };
  }, [open]);

  if (person.actions.length === 0) return null;

  function choose(action: RowActionKey) {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
    if (!onChoose?.(action)) openDialog(person, action, button.current);
  }
  function keys(e: React.KeyboardEvent) {
    const all = items(menu.current);
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : null;
    if (to !== null) {
      e.preventDefault();
      all[(to + all.length) % all.length]?.focus({ preventScroll: true });
    } else if (e.key === "Escape" || e.key === "Tab") {
      // Tab goes on from the button, not from the end of the page where the menu is drawn.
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
        className={`${iconButton({ variant: "ghost" })} relative z-10`}
        aria-label={`Actions for ${person.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-row-actions={person.id}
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
            <div
              ref={menu}
              role="menu"
              aria-label={`Actions for ${person.name}`}
              data-testid="row-menu"
              className={`fixed invisible z-40 w-56 ${menuLook}`}
              onKeyDown={keys}
            >
              {person.actions.map((action) => (
                <div key={action} role="none">
                  {action === "remove" && person.actions.length > 1 ? <hr role="separator" className="my-1 border-divider" /> : null}
                  <button type="button" role="menuitem" tabIndex={-1} className={`${menuItem} focus:bg-surface-subtle ${action === "remove" ? "text-danger-text!" : ""}`} onClick={() => choose(action)}>
                    {LABELS[action]}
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
