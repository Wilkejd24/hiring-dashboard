"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useState, useTransition } from "react";
import { setShareLinkCandidatesAction } from "../share-link-actions";
import { announceSaved, ErrorBox, secondaryButton, textButton } from "../ui";
import { CreateDialog, type PickableCandidate } from "./share-links-card";

/**
 * Story 7.15 (E07-REQ-88..90): tick open candidates in the list, then share
 * them with the committee or add them to an existing active link. Only users
 * with `share_link.manage` get the boxes and the bar (the page decides).
 */

type Selection = { selected: Set<string>; toggle: (id: string) => void; clear: () => void };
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
    clear: () => setSelected(new Set()),
  };
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

/** A tick box for one open candidate; at least 44px to tap. */
export function RowCheck({ id, name }: { id: string; name: string }) {
  const selection = useContext(SelectionContext);
  if (!selection) return null;
  return (
    <label className="relative z-10 -my-2 -ml-2 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center">
      <input type="checkbox" className="size-5" checked={selection.selected.has(id)} onChange={() => selection.toggle(id)} data-testid="row-select" />
      <span className="sr-only">Select {name}</span>
    </label>
  );
}

export type ActiveLink = { id: string; label: string };

export function SelectionBar({ roleId, candidates, links }: { roleId: string; candidates: PickableCandidate[]; links: ActiveLink[] }) {
  const selection = useContext(SelectionContext);
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [linkId, setLinkId] = useState(links[0]?.id ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!selection) return null;
  // Only still-open candidates can be shared (a ticked one that ended since is dropped).
  const open = new Set(candidates.map((c) => c.id));
  const ids = [...selection.selected].filter((id) => open.has(id));
  const dialog = creating ? (
    <CreateDialog
      roleId={roleId}
      candidates={candidates}
      initialPicked={ids}
      onClose={() => {
        setCreating(false);
        selection.clear();
      }}
    />
  ) : null;
  if (ids.length === 0) return dialog;

  function addToLink() {
    setProblem(null);
    start(async () => {
      try {
        const result = await setShareLinkCandidatesAction(linkId, { add: ids, remove: [] });
        if (!result.ok) {
          setProblem(result.error.message);
          return;
        }
        selection!.clear();
        announceSaved("Link updated");
        router.refresh();
      } catch {
        setProblem("Couldn't save. Check your connection and try again.");
      }
    });
  }

  return (
    <>
      <div
        role="region"
        aria-label="Selected candidates"
        className="sticky bottom-0 z-20 -mx-4 flex flex-wrap items-center gap-2 border-t border-alabaster bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(48,47,46,0.1)] min-[760px]:mx-0 min-[760px]:rounded-md min-[760px]:border"
        data-testid="selection-bar"
      >
        <span className="text-sm font-semibold tabular-nums" data-testid="selection-count">
          {ids.length} selected
        </span>
        <button type="button" className={secondaryButton} onClick={() => setCreating(true)} data-testid="selection-share">
          Share with committee
        </button>
        {links.length > 0 ? (
          <span className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="selection-link">
              Add to an existing link
            </label>
            <select id="selection-link" value={linkId} onChange={(e) => setLinkId(e.target.value)} className="rounded-md border border-[#cfc4ad] bg-white px-2 py-1.5 text-sm">
              {links.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
            <button type="button" className={secondaryButton} disabled={pending} onClick={addToLink} data-testid="selection-add">
              Add to link
            </button>
          </span>
        ) : null}
        <button type="button" className={textButton} onClick={selection.clear}>
          Clear
        </button>
        {problem ? <ErrorBox>{problem}</ErrorBox> : null}
      </div>
      {dialog}
    </>
  );
}
