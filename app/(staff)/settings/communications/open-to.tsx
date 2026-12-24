"use client";

import { useState } from "react";
import { Card } from "@/app/ui/card";
import { button } from "@/app/ui/styles";
import type { CommunicationsOpenTo } from "@/src/communications/model";
import { useSave } from "../../communications/use-save";
import { ErrorBox } from "../../roles/ui";
import { setCommunicationsOpenToAction } from "./actions";

const CHOICES: { key: CommunicationsOpenTo; label: string; line: string }[] = [
  { key: "nobody", label: "Nobody", line: "Staff see nothing of it. Only these settings work." },
  { key: "admins", label: "Admins", line: "Admins and people with communications access see it, to try it out." },
  { key: "everyone", label: "Everyone", line: "Everyone who signs in sees the plan. Only admins and people with communications access can change it." },
];

export function OpenTo({ openTo }: { openTo: CommunicationsOpenTo }) {
  const [chosen, setChosen] = useState(openTo);
  const { save, pending, error } = useSave();
  return (
    <Card title="Open to">
      <form
        className="flex max-w-[60ch] flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save(() => setCommunicationsOpenToAction(chosen), "Saved");
        }}
      >
        <fieldset className="m-0 flex flex-col border-0 p-0">
          <legend className="sr-only">Who communications is open to</legend>
          {CHOICES.map((c) => (
            <label key={c.key} className="flex min-h-11 cursor-pointer items-start gap-3 border-t border-divider py-3 first-of-type:border-t-0">
              <input type="radio" name="open-to" className="mt-1 size-4 shrink-0 accent-accent" value={c.key} checked={chosen === c.key} onChange={() => setChosen(c.key)} />
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold">{c.label}</span>
                <span className="text-sm text-text-muted">{c.line}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {error ? <ErrorBox>{error.message}</ErrorBox> : null}
        <button type="submit" className={`${button()} self-start`} disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
      </form>
    </Card>
  );
}
