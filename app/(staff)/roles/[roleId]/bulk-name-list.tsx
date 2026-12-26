"use client";

// The scrolling list of the candidates a bulk dialog is about to act on.

import type { Person } from "./use-bulk-run";

export function Names({ list, testId }: { list: Person[]; testId?: string }) {
  return (
    <ul className="m-0 max-h-40 list-disc overflow-y-auto pl-5 text-sm" data-testid={testId}>
      {list.map((p) => (
        <li key={p.id}>{p.name}</li>
      ))}
    </ul>
  );
}
