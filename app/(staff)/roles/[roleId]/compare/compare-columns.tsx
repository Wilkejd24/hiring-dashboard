"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Link from "@/components/controls/link";
import { Avatar } from "@/components/display/avatar";

export type CompareSection = {
  id: string;
  title: string;
  /** `cells` holds one entry per candidate, in the candidates' order. */
  rows: { id: string; heading?: string; label?: string; cells: React.ReactNode[] }[];
};

type Column = { id: string; name: string; href: string };

/**
 * One column per candidate, each row lined up across them. Below 760px one
 * candidate shows at a time; switching keeps the row you were reading in
 * the same place on screen.
 */
export function CompareColumns({ candidates, sections }: { candidates: Column[]; sections: CompareSection[] }) {
  const [shown, setShown] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const reading = useRef<{ row: Element; top: number } | null>(null);

  function show(next: number) {
    const under = bar.current!.getBoundingClientRect().bottom;
    const row = [...root.current!.querySelectorAll("[data-row]")].find((r) => r.getBoundingClientRect().bottom > under);
    reading.current = row ? { row, top: row.getBoundingClientRect().top } : null;
    setShown(next);
  }

  useLayoutEffect(() => {
    const was = reading.current;
    reading.current = null;
    if (was) window.scrollBy(0, was.row.getBoundingClientRect().top - was.top);
  }, [shown]);

  const grid = { gridTemplateColumns: `repeat(${candidates.length}, minmax(0, 1fr))` };
  const columns = "grid gap-4 max-[759px]:!grid-cols-1";
  const only = (i: number) => (i === shown ? "" : "max-[759px]:hidden");

  return (
    <div ref={root} className="flex flex-col gap-4">
      <div ref={bar} className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 -mx-4 border-b border-border bg-bg px-4 py-2 min-[760px]:top-16 min-[760px]:mx-0 min-[760px]:px-0">
        <div className={`${columns} max-[759px]:hidden`} style={grid}>
          {candidates.map((c) => (
            <h2 key={c.id} className="m-0 flex min-w-0 items-center gap-2 text-base" data-testid="compare-name">
              <Avatar name={c.name} id={c.id} size={28} />
              <Link href={c.href} className="min-w-0 break-words text-text">
                {c.name}
              </Link>
            </h2>
          ))}
        </div>
        <div className="min-[760px]:hidden">
          <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Candidate shown">
            {candidates.map((c, i) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={i === shown}
                onClick={() => show(i)}
                className={`min-h-11 min-w-0 flex-1 rounded-(--radius) border px-2 py-1 text-sm font-semibold break-words ${i === shown ? "border-accent bg-accent text-on-accent" : "border-border-strong bg-surface text-text"}`}
                data-testid="compare-tab"
              >
                {c.name.split(" ")[0]}
              </button>
            ))}
          </div>
          <p className="m-0 mt-1 break-words text-sm font-semibold">
            <Link href={candidates[shown].href} className="text-text">
              {candidates[shown].name}
            </Link>
          </p>
        </div>
      </div>
      {sections.map((s) => (
        <section key={s.id} className="flex flex-col gap-2 border-t border-divider pt-3 first-of-type:border-t-0" aria-label={s.title} data-testid={`compare-${s.id}`}>
          <h2 className="m-0 text-lg">{s.title}</h2>
          {s.rows.map((r) => (
            <div key={r.id} className="flex flex-col gap-1" data-row>
              {r.heading ? <p className="m-0 text-sm font-semibold uppercase tracking-wide text-text-muted">{r.heading}</p> : null}
              {r.label ? <h3 className="m-0 text-sm font-semibold break-words">{r.label}</h3> : null}
              <div className={columns} style={grid}>
                {r.cells.map((cell, i) => (
                  <div key={candidates[i].id} className={`min-w-0 ${only(i)}`} data-testid="compare-cell">
                    {cell}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
