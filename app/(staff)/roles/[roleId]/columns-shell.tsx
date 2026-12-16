"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "@/app/ui/icons";
import { button, menu } from "@/app/ui/styles";
import { SelectionProvider } from "./selection";

/**
 * Story 7.4 (E07-REQ-72): the candidate list's optional columns. Docs, Steps,
 * Source and Votes are hidden until chosen in "Columns"; the choice is kept in
 * this browser only. Hiding is done with CSS on the wrapper, so the server
 * renders every cell once and nothing is fetched again.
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

export function ColumnsShell({ children }: { children: React.ReactNode }) {
  const [shown, setShown] = useState<Key[]>([]);
  useEffect(() => {
    // Read after mount: the server cannot see this browser's choice.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShown(readStored());
  }, []);
  const toggle = (key: Key) => {
    const next = shown.includes(key) ? shown.filter((k) => k !== key) : [...shown, key];
    setShown(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private window or blocked storage: the choice just isn't remembered.
    }
  };
  const data = Object.fromEntries(shown.map((k) => [`data-${k}`, ""]));
  return (
    <div
      {...data}
      className="flex flex-col gap-3 [&:not([data-docs])_.col-docs]:hidden [&:not([data-steps])_.col-steps]:hidden [&:not([data-source])_.col-source]:hidden [&:not([data-votes])_.col-votes]:hidden"
      data-testid="candidate-list"
    >
      <details className="relative self-end max-[759px]:hidden">
        <summary className={`${button({ variant: "ghost", size: "sm" })} cursor-pointer list-none`} data-testid="columns-menu">
          Columns
          <ChevronDown size={14} />
        </summary>
        <div className={`absolute right-0 z-10 mt-1 flex min-w-40 flex-col gap-1 p-3 ${menu}`}>
          {OPTIONAL.map((o) => (
            <label key={o.key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={shown.includes(o.key)} onChange={() => toggle(o.key)} className="size-4" />
              {o.label}
            </label>
          ))}
        </div>
      </details>
      <SelectionProvider>{children}</SelectionProvider>
    </div>
  );
}
