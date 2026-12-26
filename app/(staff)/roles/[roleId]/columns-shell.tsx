"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { ChevronDown } from "@/components/icons/icons";
import { SegmentedControl } from "@/components/controls/segmented-control";
import { button, menu } from "@/components/controls/styles";
import { SelectionProvider, useSelection } from "./selection";
import { viewCookieName, type CandidateView } from "./view-cookie";

/**
 * The state the candidate toolbar shares with the list and the board: List or
 * Board (story 17.1), the list's optional columns, and Select mode on a phone.
 *
 * Story 7.4 (E07-REQ-72): Docs, Steps, Source and Votes are hidden until chosen
 * in "Columns"; the choice is kept in this browser only. Hiding is done with CSS
 * on the wrapper, so the server renders every cell once and nothing is fetched
 * again.
 */

const OPTIONAL = [
  { key: "docs", label: "Docs" },
  { key: "steps", label: "Steps" },
  { key: "source", label: "Source" },
  { key: "votes", label: "Votes" },
] as const;
type Key = (typeof OPTIONAL)[number]["key"];
const STORAGE_KEY = "hiring.candidate-list.columns";

function readStored(): Key[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? OPTIONAL.map((o) => o.key).filter((k) => parsed.includes(k)) : [];
  } catch {
    return [];
  }
}

type Shell = {
  view: CandidateView;
  setView: (view: CandidateView) => void;
  shown: Key[];
  toggleColumn: (key: Key) => void;
  selecting: boolean;
  setSelecting: (on: boolean) => void;
};
const ShellContext = createContext<Shell | null>(null);
const useShell = () => useContext(ShellContext)!;

export function ColumnsShell({ userId, initialView, children }: { userId: string; initialView: CandidateView; children: React.ReactNode }) {
  const [view, setViewState] = useState(initialView);
  const [shown, setShown] = useState<Key[]>([]);
  const [selecting, setSelecting] = useState(false);
  useEffect(() => {
    // Read after mount: the server cannot see this browser's choice.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShown(readStored());
  }, []);
  const toggleColumn = (key: Key) => {
    const next = shown.includes(key) ? shown.filter((k) => k !== key) : [...shown, key];
    setShown(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private window or blocked storage: the choice just isn't remembered.
    }
  };
  const setView = (next: CandidateView) => {
    setViewState(next);
    document.cookie = `${viewCookieName(userId)}=${next}; path=/; max-age=31536000; samesite=lax`;
  };
  const data = Object.fromEntries(shown.map((k) => [`data-${k}`, ""]));
  return (
    <div
      {...data}
      data-selecting={selecting ? "" : undefined}
      className="group/list flex min-w-0 flex-col gap-4 [&:not([data-docs])_.col-docs]:hidden [&:not([data-steps])_.col-steps]:hidden [&:not([data-source])_.col-source]:hidden [&:not([data-votes])_.col-votes]:hidden"
    >
      <SelectionProvider>
        <ShellContext.Provider value={{ view, setView, shown, toggleColumn, selecting, setSelecting }}>{children}</ShellContext.Provider>
      </SelectionProvider>
    </div>
  );
}

/** The list or the board, whichever is chosen. */
export function ViewPanes({ list, board }: { list: React.ReactNode; board: React.ReactNode }) {
  return useShell().view === "board" ? board : list;
}

export function ViewSwitch() {
  const { view, setView } = useShell();
  return (
    <SegmentedControl
      label="View"
      selected={view}
      onSelect={(key) => setView(key as CandidateView)}
      segments={[
        { key: "list", label: "List", testId: "view-list" },
        { key: "board", label: "Board", testId: "view-board" },
      ]}
    />
  );
}

export function ColumnsMenu() {
  const { view, shown, toggleColumn } = useShell();
  if (view !== "list") return null;
  return (
    <details className="relative max-[759px]:hidden">
      <summary className={`${button({ variant: "ghost" })} cursor-pointer list-none`} data-testid="columns-menu">
        Columns
        <ChevronDown size={14} />
      </summary>
      <div className={`absolute right-0 z-10 mt-1 flex min-w-40 flex-col gap-1 p-3 ${menu}`}>
        {OPTIONAL.map((o) => (
          <label key={o.key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={shown.includes(o.key)} onChange={() => toggleColumn(o.key)} className="size-4" />
            {o.label}
          </label>
        ))}
      </div>
    </details>
  );
}

/** A phone shows the list's tick boxes only after Select; Done clears what was ticked. */
export function SelectToggle() {
  const { view, selecting, setSelecting } = useShell();
  const selection = useSelection();
  if (view !== "list") return null;
  return (
    <button
      type="button"
      className={`${button({ variant: "ghost" })} min-[760px]:hidden`}
      onClick={() => {
        if (selecting) selection?.clear();
        setSelecting(!selecting);
      }}
      data-testid="select-toggle"
    >
      {selecting ? "Done" : "Select"}
    </button>
  );
}
