"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useState, useTransition } from "react";
import { setShareLinkCandidatesAction } from "../share-link-actions";
import type { TemplateOption } from "@/data/access/messages";
import type { Stage } from "@/data/hiring/setup-definition";
import { COMPARE_MAX, COMPARE_MIN } from "@/data/hiring/compare-model";
import Link from "@/components/controls/link";
import { button, inputClass, secondaryButton, textButton } from "@/components/controls/styles";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { DeclineDialog } from "./bulk-decline-dialog";
import { MoveDialog } from "./bulk-move-dialog";
import { SendDialog } from "./bulk-send-dialog";
import type { Person } from "./use-bulk-run";
import { CreateDialog } from "./create-share-link-dialog";
import type { PickableCandidate } from "./share-link-picks";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/**
 * Story 7.15 (E07-REQ-88..90) and story 16.4: tick open candidates in the
 * list, then move them to a stage, send each a message, decline them, share
 * them with the committee or add them to an existing link. The page decides
 * which of these the user gets; the boxes show when there is at least one.
 */

type Selection = { selected: Set<string>; toggle: (id: string) => void; remove: (ids: string[]) => void; clear: () => void };
const SelectionContext = createContext<Selection | null>(null);

export function SelectionProvider({ children }: { children: React.ReactNode }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const value: Selection = {
    selected,
    toggle: (id) =>
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    remove: (ids) => setSelected((prev) => new Set([...prev].filter((id) => !ids.includes(id)))),
    clear: () => setSelected(new Set()),
  };
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export const useSelection = () => useContext(SelectionContext);

/** A tick box for one open candidate; at least 44px to tap. */
export function RowCheck({ id, name }: { id: string; name: string }) {
  const selection = useContext(SelectionContext);
  if (!selection) return null;
  return (
    <label className="relative z-10 -my-2 -ml-2 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center max-[759px]:hidden max-[759px]:group-data-[selecting]/list:inline-flex">
      <input type="checkbox" className="size-5" checked={selection.selected.has(id)} onChange={() => selection.toggle(id)} data-testid="row-select" />
      <span className="sr-only">Select {name}</span>
    </label>
  );
}

export type ActiveLink = { id: string; label: string };

/** What the signed-in user may do with ticked candidates (each action checks again on the server). */
export type BulkOptions = {
  people: Person[];
  /** Stages of the role's current setup, or null when the user can't move or decline. */
  stages: Stage[] | null;
  /** Active message templates, or null when the user can't send. */
  templates: TemplateOption[] | null;
  share: { candidates: PickableCandidate[]; links: ActiveLink[] } | null;
  /** Two or more candidates are open, so two to four can be compared. */
  compare: boolean;
};

type Open = { kind: "move" | "send" | "decline"; picked: Person[] };

export function SelectionBar({ roleId, people, stages, templates, share, compare }: { roleId: string } & BulkOptions) {
  const selection = useContext(SelectionContext);
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [sheet, setSheet] = useState(false);
  // The people are kept as they were when the dialog opened, so its results stay after the list changes.
  const [acting, setActing] = useState<Open | null>(null);
  const links = share?.links ?? [];
  const [linkId, setLinkId] = useState(links[0]?.id ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!selection) return null;
  // Only still-open candidates count (a ticked one that ended since is dropped).
  const picked = people.filter((p) => selection.selected.has(p.id));
  const ids = picked.map((p) => p.id);

  const close = () => setActing(null);
  const done = (doneIds: string[]) => {
    selection.remove(doneIds);
    router.refresh();
  };
  const dialogs = (
    <>
      {share && creating ? (
        <CreateDialog
          roleId={roleId}
          candidates={share.candidates}
          initialPicked={ids}
          onClose={() => {
            setCreating(false);
            selection.clear();
          }}
        />
      ) : null}
      {acting?.kind === "move" && stages ? <MoveDialog picked={acting.picked} stages={stages} onClose={close} onDone={done} /> : null}
      {acting?.kind === "send" && templates ? <SendDialog picked={acting.picked} templates={templates} onClose={close} onDone={done} /> : null}
      {acting?.kind === "decline" ? <DeclineDialog picked={acting.picked} roleId={roleId} canSend={templates !== null} onClose={close} onDone={done} /> : null}
    </>
  );

  function addToLink() {
    setProblem(null);
    start(async () => {
      try {
        const result = await setShareLinkCandidatesAction(linkId, { add: ids, remove: [] });
        if (!result.ok) {
          setProblem(result.error.message);
          return;
        }
        setSheet(false);
        selection!.clear();
        announceSaved("Link updated");
        router.refresh();
      } catch {
        setProblem(COULD_NOT_SAVE);
      }
    });
  }

  /** The same actions in the bar (laptop) and in the sheet (phone). */
  const actions = (where: "bar" | "sheet") => {
    const act = (kind: Open["kind"]) => {
      setSheet(false);
      setActing({ kind, picked });
    };
    const look = where === "sheet" ? `${secondaryButton} w-full` : secondaryButton;
    const testId = (name: string) => (where === "bar" ? `selection-${name}` : `sheet-${name}`);
    const comparable = ids.length >= COMPARE_MIN && ids.length <= COMPARE_MAX;
    return (
      <>
        {!compare ? null : comparable ? (
          <Link href={`/roles/${roleId}/compare?ids=${ids.join(",")}`} className={`${look} inline-flex items-center justify-center no-underline hover:no-underline`} data-testid={testId("compare")}>
            Compare
          </Link>
        ) : (
          <button type="button" className={look} disabled data-testid={testId("compare")}>
            Compare {COMPARE_MIN} to {COMPARE_MAX}
          </button>
        )}
        {stages ? (
          <button type="button" className={look} onClick={() => act("move")} data-testid={testId("move")}>
            Move to stage
          </button>
        ) : null}
        {templates ? (
          <button type="button" className={look} onClick={() => act("send")} data-testid={testId("send")}>
            Send message
          </button>
        ) : null}
        {stages ? (
          <button type="button" className={where === "sheet" ? `${button({ variant: "danger" })} w-full` : secondaryButton} onClick={() => act("decline")} data-testid={testId("decline")}>
            Decline
          </button>
        ) : null}
        {share ? (
          <button
            type="button"
            className={look}
            onClick={() => {
              setSheet(false);
              setCreating(true);
            }}
            data-testid={testId("share")}
          >
            Share with committee
          </button>
        ) : null}
        {links.length > 0 ? (
          <span className={`flex flex-wrap items-center gap-2 ${where === "sheet" ? "w-full" : ""}`}>
            <label className="sr-only" htmlFor={`${where}-link`}>
              Add to an existing link
            </label>
            <select id={`${where}-link`} value={linkId} onChange={(e) => setLinkId(e.target.value)} className={`${inputClass} ${where === "sheet" ? "" : "w-auto"}`}>
              {links.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
            <button type="button" className={look} disabled={pending} onClick={addToLink} data-testid={testId("add")}>
              Add to link
            </button>
          </span>
        ) : null}
      </>
    );
  };

  // The dialogs keep the same place in the tree with or without the bar, so their results
  // stay when the last ticked candidate is done.
  const bar = ids.length === 0 ? null : (
    <>
      <div
        role="region"
        aria-label="Selected candidates"
        className="sticky bottom-[var(--tabbar-h)] z-20 -mx-4 flex items-center gap-2 border-t border-border bg-surface px-4 py-2 shadow-pop min-[760px]:bottom-0 min-[760px]:mx-0 min-[760px]:flex-wrap min-[760px]:rounded-(--radius-lg) min-[760px]:border min-[760px]:py-3"
        data-testid="selection-bar"
      >
        <span className="text-sm font-semibold tabular-nums" data-testid="selection-count">
          {ids.length} selected
        </span>
        {/* Phone: one row, the actions in a sheet. */}
        <button type="button" className={`${button({ variant: "primary" })} ml-auto min-[760px]:hidden`} onClick={() => setSheet(true)} data-testid="selection-actions">
          Actions
        </button>
        <span className="contents max-[759px]:hidden">{actions("bar")}</span>
        <button type="button" className={textButton} onClick={selection.clear}>
          Clear
        </button>
        {problem && !sheet ? <ErrorBox>{problem}</ErrorBox> : null}
      </div>
      <Dialog open={sheet} onClose={() => setSheet(false)} title={`${ids.length} selected`} testId="selection-sheet">
        <div className="flex flex-col gap-2">
          {actions("sheet")}
          {problem ? <ErrorBox>{problem}</ErrorBox> : null}
          <button type="button" className={textButton} onClick={() => setSheet(false)}>
            Cancel
          </button>
        </div>
      </Dialog>
    </>
  );

  return (
    <>
      {bar}
      {dialogs}
    </>
  );
}
