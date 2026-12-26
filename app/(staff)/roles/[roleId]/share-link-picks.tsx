"use client";

// The checklist of candidates on a committee link, with the types the link dialogs share.

export type PickableCandidate = { id: string; name: string };
/** Any application of the role (for naming picks that are no longer open). */
export type RoleCandidate = PickableCandidate & { outcome: "hired" | "declined" | "withdrew" | null };

export const OUTCOME_NOTE = { hired: "Hired", declined: "Declined, not shown", withdrew: "Withdrew, not shown" } as const;

export type Problem = { message: string; fields?: Record<string, string> } | null;

export function CandidatePicks({
  candidates,
  picked,
  onChange,
}: {
  candidates: (PickableCandidate & { note?: string; addable?: boolean })[];
  picked: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  if (candidates.length === 0) return <p className="text-sm text-text-muted">No open candidates to share.</p>;
  return (
    <fieldset className="max-h-64 overflow-y-auto rounded-(--radius) border border-border px-3 py-2">
      <legend className="eyebrow px-1">Candidates</legend>
      {candidates.map((c) => (
        <label key={c.id} className="flex min-h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={picked.has(c.id)}
            // Only open candidates can be added; a current pick can always be removed.
            disabled={c.addable === false && !picked.has(c.id)}
            onChange={(e) => {
              const next = new Set(picked);
              if (e.target.checked) next.add(c.id);
              else next.delete(c.id);
              onChange(next);
            }}
          />
          {c.name}
          {c.note ? <span className="text-sm text-text-muted">({c.note})</span> : null}
        </label>
      ))}
    </fieldset>
  );
}
