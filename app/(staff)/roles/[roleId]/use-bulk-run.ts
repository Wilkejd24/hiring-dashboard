"use client";

// Runs a bulk action one candidate at a time and keeps each answer, for the dialogs on the selected candidates.

import { useRef, useState } from "react";
import { bulkDoneAction } from "./bulk-actions";

/**
 * Story 16.4: the dialogs behind Move to stage, Send message and Decline on the
 * selected candidates. Each dialog works through its list one candidate at a
 * time and then says who was done and who wasn't, and why.
 */

export type Person = { id: string; name: string; hasEmail: boolean };
export type Outcome = { person: Person; ok: boolean; note?: string; messageId?: string };

const CONNECTION = "Couldn't reach the dashboard. Check their profile before trying again.";
export const people = (n: number) => `${n} ${n === 1 ? "candidate" : "candidates"}`;

/** Runs one call per person, in order, keeping each answer. */
export function useRun(onDone: (doneIds: string[]) => void) {
  const [progress, setProgress] = useState<{ at: number; of: number } | null>(null);
  const [outcomes, setOutcomes] = useState<Outcome[] | null>(null);
  const running = useRef(false);
  async function run(list: Person[], one: (person: Person) => Promise<Omit<Outcome, "person">>) {
    if (running.current) return;
    running.current = true;
    const all: Outcome[] = [];
    for (const [i, person] of list.entries()) {
      setProgress({ at: i + 1, of: list.length });
      try {
        all.push({ person, ...(await one(person)) });
      } catch {
        all.push({ person, ok: false, note: CONNECTION });
      }
    }
    try {
      await bulkDoneAction();
    } catch {
      // The changes are saved; the list catches up on the next load.
    }
    running.current = false;
    setProgress(null);
    setOutcomes(all);
    onDone(all.filter((o) => o.ok).map((o) => o.person.id));
  }
  return { progress, outcomes, run };
}

export type DialogProps = { picked: Person[]; onClose: () => void; onDone: (doneIds: string[]) => void };
