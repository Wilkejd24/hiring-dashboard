"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Ellipsis } from "@/app/ui/icons";
import { iconButton, menu as menuLook, menuItem, select as selectClass } from "@/app/ui/styles";
import type { StageChange } from "@/src/hiring/stage-changes";
import { MAX_STAGE_NAME, MAX_STAGES } from "@/src/hiring/setup-text";
import { mayDiscard } from "../../leaving";
import { changeStageAction } from "../stage-actions";
import { Dialog, ErrorBox, inputClass, primaryButton, secondaryButton, textButton, useUnsavedGuard } from "../ui";

/**
 * Story 17.4: quick stage changes where the work is: the board's column menus
 * and "+ Add stage", and "Edit stages" in the role's ⋯ menu. Each change saves
 * at once; the server applies it to the newest stages and checks `role.manage`.
 */

export type StageList = {
  roleId: string;
  stages: { id: string; name: string }[];
  /** Open applications by stage id, archived ones included. */
  open: Record<string, number>;
  /** Of those, the archived ones. */
  archived: Record<string, number>;
};

type Done = Extract<Awaited<ReturnType<typeof changeStageAction>>, { ok: true }>["data"];
export type Notice = { text: string; undo?: StageChange };

const UNREACHABLE = "Couldn't reach the dashboard. Reload to see whether it saved.";

export function useStageChanges(roleId: string) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** `say` words the confirmation, with the change that would take it back where that is safe. */
  function run(change: StageChange, say: (done: Done) => Notice | null, after?: () => void) {
    setError(null);
    setNotice(null);
    start(async () => {
      try {
        const result = await changeStageAction(roleId, change);
        if (!result.ok) return setError(result.error.message);
        setNotice(result.data.changed ? say(result.data) : null);
        after?.();
      } catch {
        setError(UNREACHABLE);
      }
    });
  }

  return {
    pending,
    notice,
    error,
    run,
    clear: () => (setNotice(null), setError(null)),
    add: (name: string, afterStageId: string | null | undefined, after?: () => void) =>
      run(
        { kind: "add", name, afterStageId },
        (done) => ({ text: `Added “${done.stage!.name}”.`, undo: { kind: "remove", stageId: done.stage!.id, expected: 0 } }),
        after,
      ),
    rename: (stage: { id: string; name: string }, name: string, after?: () => void) =>
      run(
        { kind: "rename", stageId: stage.id, from: stage.name, name },
        () => ({ text: `Renamed to “${name.trim()}”.`, undo: { kind: "rename", stageId: stage.id, from: name.trim(), name: stage.name } }),
        after,
      ),
    move: (stage: { id: string; name: string }, by: -1 | 1, after?: () => void) =>
      run({ kind: "move", stageId: stage.id, by }, () => ({ text: `Moved “${stage.name}”.`, undo: { kind: "move", stageId: stage.id, by: by === 1 ? -1 : 1 } }), after),
    remove: (stage: { id: string; name: string }, count: number, to: { id: string; name: string } | null, after?: () => void) =>
      run(
        { kind: "remove", stageId: stage.id, toStageId: to?.id, expected: count },
        (done) =>
          done.movedCount > 0
            ? { text: `Moved ${done.movedCount === 1 ? "1 person" : `${done.movedCount} people`} to ${to!.name} and removed “${stage.name}”.` }
            : { text: `Removed “${stage.name}”.`, undo: { kind: "restore", stage: done.stage!, index: done.index } },
        after,
      ),
    undo: () => notice?.undo && run(notice.undo, () => ({ text: "Undone." })),
  };
}

export type StageChanges = ReturnType<typeof useStageChanges>;

/** The short confirmation with Undo. The live region stays mounted so it is announced. */
export function StageNotice({ changes, floating = false }: { changes: StageChanges; floating?: boolean }) {
  const { notice, pending } = changes;
  const undo = useRef<HTMLButtonElement>(null);
  // The control that was used may be gone (a removed column): don't leave focus on the page.
  useEffect(() => {
    if (notice && document.activeElement === document.body) undo.current?.focus({ preventScroll: true });
  }, [notice]);
  return (
    <div
      role="status"
      className={floating ? "pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4" : "flex"}
      style={floating ? { bottom: "calc(1.5rem + var(--tabbar-h))" } : undefined}
    >
      {notice ? (
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-(--radius-lg) border border-border bg-surface py-1.5 pr-1.5 pl-4 text-sm shadow-pop" data-testid="stage-notice">
          <span className="mr-1">{notice.text}</span>
          {notice.undo ? (
            <button ref={undo} type="button" className={`${textButton} min-h-11`} disabled={pending} onClick={changes.undo}>
              Undo
            </button>
          ) : null}
          <button type="button" className={`${textButton} min-h-11 font-normal`} onClick={changes.clear}>
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Where a new stage can go: at the end, first, or after any stage. */
function PlaceSelect({ id, stages, value, onChange }: { id: string; stages: StageList["stages"]; value: string; onChange: (v: string) => void }) {
  return (
    <select id={id} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">At the end</option>
      <option value="first">First</option>
      {stages.map((s) => (
        <option key={s.id} value={s.id}>
          After {s.name}
        </option>
      ))}
    </select>
  );
}

const UNSAVED_STAGE = "Discard this unsaved stage?";
const UNSAVED_NAME = "Discard this unsaved name?";
const placeOf = (value: string) => (value === "" ? undefined : value === "first" ? null : value);
const fullMessage = `A role can have at most ${MAX_STAGES} stages.`;

export function AddStageForm({
  list,
  changes,
  afterStageId,
  onDone,
  onCancel,
}: {
  list: StageList;
  changes: StageChanges;
  /** Preselected place; left out, the end. */
  afterStageId?: string;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const id = useId();
  const [name, setName] = useState("");
  const [place, setPlace] = useState(afterStageId ?? "");
  const full = list.stages.length >= MAX_STAGES;
  useUnsavedGuard(name.trim() !== "" && !changes.pending, UNSAVED_STAGE);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || full) return;
        changes.add(name, placeOf(place), () => {
          setName("");
          onDone?.();
        });
      }}
    >
      <div>
        <label htmlFor={`${id}-name`} className="mb-1 block text-[13px] font-semibold">
          {onCancel ? "Name" : "Add a stage"}
        </label>
        <input id={`${id}-name`} autoFocus={Boolean(onCancel)} className={inputClass} maxLength={MAX_STAGE_NAME} value={name} onChange={(e) => setName(e.target.value)} disabled={full} />
      </div>
      <div>
        <label htmlFor={`${id}-place`} className="mb-1 block text-[13px] font-semibold">
          Where
        </label>
        <PlaceSelect id={`${id}-place`} stages={list.stages} value={list.stages.some((s) => s.id === place) || place === "first" ? place : ""} onChange={setPlace} />
      </div>
      {full ? <p className="m-0 text-sm text-text-muted">{fullMessage}</p> : null}
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <button type="button" className={secondaryButton} onClick={onCancel}>
            Cancel
          </button>
        ) : null}
        <button type="submit" className={onCancel ? primaryButton : secondaryButton} disabled={full || changes.pending || !name.trim()}>
          Add stage
        </button>
      </div>
    </form>
  );
}

/**
 * The remove confirmation. An empty stage needs one click; with people in it,
 * choose where they go (their history shows the move; nothing is sent).
 */
export function RemoveStageForm({
  stage,
  others,
  count,
  archived,
  pending,
  note,
  onConfirm,
  onCancel,
}: {
  stage: { id: string; name: string };
  /** The stages that remain, in order, with where the removed one stood. */
  others: { stages: { id: string; name: string }[]; at: number };
  count: number;
  archived: number;
  pending: boolean;
  note?: string;
  onConfirm: (to: { id: string; name: string } | null) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const fallback = others.stages[Math.max(0, others.at - 1)]?.id ?? "";
  const [chosen, setChosen] = useState(fallback);
  const to = others.stages.find((s) => s.id === chosen) ?? others.stages.find((s) => s.id === fallback) ?? null;
  const people = count === 1 ? "1 person" : `${count} people`;
  return (
    <form
      className="flex flex-col gap-3"
      data-testid="remove-stage"
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm(count > 0 ? to : null);
      }}
    >
      {count > 0 ? (
        <>
          <p className="m-0 text-sm">
            {count === 1 ? "1 person is" : `${count} people are`} in “{stage.name}”
            {archived > 0 ? ` (${archived === count ? (count === 1 ? "archived" : "all archived") : `${archived} of them archived`})` : ""}.
          </p>
          <div>
            <label htmlFor={id} className="mb-1 block text-[13px] font-semibold">
              Move {count === 1 ? "them" : "all of them"} to
            </label>
            <select id={id} autoFocus className={selectClass} value={to?.id ?? ""} onChange={(e) => setChosen(e.target.value)}>
              {others.stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <p className="m-0 text-sm text-text-muted">{note ?? "Their history will show the move. No email is sent."}</p>
        </>
      ) : (
        <p className="m-0 text-sm">No one is in “{stage.name}”.</p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" autoFocus={count === 0} className={primaryButton} disabled={pending || (count > 0 && !to)}>
          {count > 0 ? `Move ${people} and remove` : "Remove stage"}
        </button>
      </div>
    </form>
  );
}

/** `RemoveStageForm` fed from the role's current counts. */
function Removal({ list, stageId, changes, onDone, onCancel }: { list: StageList; stageId: string; changes: StageChanges; onDone: () => void; onCancel: () => void }) {
  const at = list.stages.findIndex((s) => s.id === stageId);
  if (at < 0) return null;
  const stage = list.stages[at];
  const count = list.open[stageId] ?? 0;
  return (
    <RemoveStageForm
      stage={stage}
      others={{ stages: list.stages.filter((s) => s.id !== stageId), at }}
      count={count}
      archived={list.archived[stageId] ?? 0}
      pending={changes.pending}
      onConfirm={(to) => changes.remove(stage, count, to, onDone)}
      onCancel={onCancel}
    />
  );
}

export function RenameStageForm({ stage, changes, onDone, onCancel }: { stage: { id: string; name: string }; changes: StageChanges; onDone: () => void; onCancel: () => void }) {
  const id = useId();
  const [name, setName] = useState(stage.name);
  useUnsavedGuard(name.trim() !== stage.name && !changes.pending, UNSAVED_NAME);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim() === stage.name) return onDone();
        changes.rename(stage, name, onDone);
      }}
    >
      <div>
        <label htmlFor={id} className="mb-1 block text-[13px] font-semibold">
          Name
        </label>
        <input id={id} autoFocus onFocus={(e) => e.target.select()} className={inputClass} maxLength={MAX_STAGE_NAME} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={changes.pending || !name.trim()}>
          Save
        </button>
      </div>
    </form>
  );
}

export type StageDialog = { kind: "add"; afterStageId?: string } | { kind: "rename" | "remove"; stageId: string };

/** The board's one dialog at a time: add, rename or remove. */
export function StageDialogs({ list, changes, open, onClose }: { list: StageList; changes: StageChanges; open: StageDialog | null; onClose: () => void }) {
  if (!open) return null;
  const stage = open.kind === "add" ? undefined : list.stages.find((s) => s.id === open.stageId);
  if (open.kind !== "add" && !stage) return null;
  const close = () => (changes.clear(), onClose());
  return (
    <Dialog open onClose={close} title={open.kind === "add" ? "Add stage" : `${open.kind === "rename" ? "Rename" : "Remove"} “${stage!.name}”`} testId="stage-dialog">
      {open.kind === "add" ? (
        <AddStageForm list={list} changes={changes} afterStageId={open.afterStageId} onDone={onClose} onCancel={close} />
      ) : open.kind === "rename" ? (
        <RenameStageForm stage={stage!} changes={changes} onDone={onClose} onCancel={close} />
      ) : (
        <Removal list={list} stageId={stage!.id} changes={changes} onDone={onClose} onCancel={close} />
      )}
      {changes.error ? (
        <div className="mt-3">
          <ErrorBox>{changes.error}</ErrorBox>
        </div>
      ) : null}
    </Dialog>
  );
}

const square = `${iconButton()} shrink-0`;

/** "Edit stages": add, rename, reorder and remove in one dialog. */
export function EditStagesDialog({ list, onClose }: { list: StageList; onClose: () => void }) {
  const changes = useStageChanges(list.roleId);
  const [removing, setRemoving] = useState<string | null>(null);
  const rows = useRef<HTMLOListElement>(null);
  const refocus = useRef<string | null>(null);
  // A name saves when its box is left; until then it is only typed.
  const [renaming, setRenaming] = useState(false);
  useUnsavedGuard(renaming, UNSAVED_NAME);
  const target = list.stages.find((s) => s.id === removing);

  // A reordered row keeps the focus on its arrow (or the other one, at an end).
  useEffect(() => {
    if (!refocus.current || changes.pending) return;
    const [id, by] = refocus.current.split(":");
    refocus.current = null;
    const find = (d: string) => rows.current?.querySelector<HTMLButtonElement>(`[data-move="${id}:${d}"]:not(:disabled)`);
    (find(by) ?? find(by === "1" ? "-1" : "1"))?.focus();
  });

  return (
    <Dialog open onClose={onClose} title={target ? `Remove “${target.name}”` : "Edit stages"} testId="edit-stages">
      {target ? (
        <Removal list={list} stageId={target.id} changes={changes} onDone={() => setRemoving(null)} onCancel={() => (changes.clear(), setRemoving(null))} />
      ) : (
        <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto p-0.5">
          <ol ref={rows} className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Stages in order">
            {list.stages.map((stage, i) => {
              const commit = (input: HTMLInputElement) => {
                const name = input.value.trim();
                if (!name) input.value = stage.name;
                else if (name !== stage.name && !changes.pending) changes.rename(stage, name);
              };
              const move = (by: -1 | 1) => {
                refocus.current = `${stage.id}:${by}`;
                changes.move(stage, by);
              };
              return (
                <li key={stage.id} className="flex items-center gap-1.5" data-testid="edit-stage-row">
                  <input
                    key={stage.name}
                    aria-label={`Stage ${i + 1} name`}
                    defaultValue={stage.name}
                    maxLength={MAX_STAGE_NAME}
                    className={`${inputClass} min-w-0 flex-1`}
                    onChange={(e) => setRenaming(e.target.value.trim() !== stage.name)}
                    onBlur={(e) => {
                      setRenaming(false);
                      commit(e.currentTarget);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        setRenaming(false);
                        commit(e.currentTarget);
                      }
                    }}
                  />
                  <button type="button" className={square} data-move={`${stage.id}:-1`} aria-label={`Move ${stage.name} up`} disabled={i === 0 || changes.pending} onClick={() => move(-1)}>
                    <span aria-hidden="true">↑</span>
                  </button>
                  <button type="button" className={square} data-move={`${stage.id}:1`} aria-label={`Move ${stage.name} down`} disabled={i === list.stages.length - 1 || changes.pending} onClick={() => move(1)}>
                    <span aria-hidden="true">↓</span>
                  </button>
                  <button type="button" className={square} aria-label={`Remove ${stage.name}`} disabled={list.stages.length === 1 || changes.pending} onClick={() => (changes.clear(), setRemoving(stage.id))}>
                    <span aria-hidden="true">✕</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <AddStageForm list={list} changes={changes} />
        </div>
      )}
      {changes.error ? (
        <div className="mt-3">
          <ErrorBox>{changes.error}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <StageNotice changes={changes} />
        {target ? null : (
          <button type="button" className={`${textButton} ml-auto min-h-11`} onClick={() => mayDiscard(UNSAVED_STAGE) && onClose()}>
            Done
          </button>
        )}
      </div>
    </Dialog>
  );
}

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
