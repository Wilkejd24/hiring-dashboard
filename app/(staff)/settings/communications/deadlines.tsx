"use client";

import { useId, useState, type ReactNode } from "react";
import { Card } from "@/components/display/card";
import { Palette, Users } from "@/components/icons/icons";
import { button, select } from "@/components/controls/styles";
import { ANSWER_DAYS_MAX, DEADLINE_WEEKS_MAX, TEAM_TIME, tooShort, type DeadlineKind, type Deadlines, type Season } from "@/data/communications/deadlines";
import { useSave } from "@/components/forms/use-save";
import { ErrorBox } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { saveDeadlinesAction } from "./actions";

const OURS: [DeadlineKind, string][] = [
  ["tell", "Telling people about it"],
  ["signup", "A sign-up"],
];
const TEAMS: [DeadlineKind, string][] = [
  ["event", "Most designs"],
  ["series", "A logo or a sermon series"],
  ["shirts", "Shirts or giveaways"],
  ["booklet", "A brochure or booklet"],
  ["big", "Five or more kinds of things, like Easter or VBS"],
  ["short", "A short opening video"],
  ["long", "A longer video"],
];
const BUSY: [Season, string, string][] = [
  ["easter", "Easter", "the 2 weeks before"],
  ["school", "Back to school", "from August 10"],
  ["christmas", "Christmas", "from December 15"],
];

const upTo = (most: number, one: string) => Array.from({ length: most }, (_, i) => ({ n: i + 1, words: `${i + 1} ${one}${i === 0 ? "" : "s"}` }));

function Row({ name, line, value, most, unit, warning, onChange }: { name: string; line?: string; value: number; most: number; unit: "week" | "day"; warning?: string; onChange: (n: number) => void }) {
  const id = useId();
  const described = [line ? `${id}-line` : "", warning ? `${id}-warning` : ""].filter(Boolean).join(" ");
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-2.5 max-[759px]:px-4" data-testid="deadline" data-name={name}>
      <div className="min-w-0">
        <label htmlFor={id} className="font-semibold">
          {name}
        </label>
        {line ? (
          <p id={`${id}-line`} className="m-0 text-sm text-text-muted">
            {line}
          </p>
        ) : null}
        {/* Always there, so a warning that comes is read out. */}
        <p id={`${id}-warning`} role="status" className="m-0 text-sm font-semibold text-warning-text">
          {warning}
        </p>
      </div>
      <div className="w-[7.5rem] shrink-0">
        <select id={id} className={`${select} min-h-11 text-base`} aria-describedby={described || undefined} value={value} onChange={(e) => onChange(Number(e.target.value))}>
          {upTo(most, unit).map((o) => (
            <option key={o.n} value={o.n}>
              {o.words}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function Group({ icon, title, aside, children }: { icon: ReactNode; title: string; aside?: string; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card">
      <div className="flex items-center gap-2.5 bg-accent-soft px-5 py-3 text-accent-soft-text max-[759px]:px-4">
        {icon}
        <h3 className="m-0 text-text">{title}</h3>
        {aside ? <span className="ml-auto text-sm max-[759px]:hidden">{aside}</span> : null}
      </div>
      <div className="divide-y divide-divider">{children}</div>
    </section>
  );
}

/** Story 22.12: one time for each kind of request, the busy seasons, and how soon a request is answered. */
export function DeadlinesForm({ start }: { start: Deadlines }) {
  const [kept, setKept] = useState(start);
  const [value, setValue] = useState(start);
  const { save, pending, error, fixed } = useSave();
  useUnsavedGuard(useChanged(value, kept) && !pending, "Discard your changes to the deadlines?");
  const change = (next: Partial<Deadlines>) => {
    fixed("deadlines");
    setValue((was) => ({ ...was, ...next }));
  };
  const rows = (list: [DeadlineKind, string][]) =>
    list.map(([kind, name]) => (
      <Row
        key={kind}
        name={name}
        line={TEAM_TIME[kind] ? `Design team: ${TEAM_TIME[kind].words}` : undefined}
        value={value.weeks[kind]}
        most={DEADLINE_WEEKS_MAX}
        unit="week"
        warning={tooShort(kind, value.weeks[kind]) ? "Shorter than the design team needs." : undefined}
        onChange={(n) => change({ weeks: { ...value.weeks, [kind]: n } })}
      />
    ));
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => saveDeadlinesAction(value), "Saved", () => setKept(value));
      }}
    >
      <Group icon={<Users size={18} />} title="What we do ourselves">
        {rows(OURS)}
      </Group>
      <Group icon={<Palette size={18} />} title="What the design team makes" aside="Their time is included">
        {rows(TEAMS)}
      </Group>
      <Card as="div">
        <fieldset className="m-0 border-0 p-0">
          <legend className="p-0 font-semibold">Add a week in busy seasons</legend>
          <p className="m-0 text-sm text-text-muted">For designs and videos only.</p>
          <div className="mt-1 flex flex-wrap gap-x-6 max-[759px]:flex-col">
            {BUSY.map(([season, name, when]) => (
              <label key={season} className="flex min-h-11 items-center gap-2.5">
                <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={value.seasons[season]} onChange={(e) => change({ seasons: { ...value.seasons, [season]: e.target.checked } })} />
                <span>
                  <span className="font-semibold">{name}</span> <span className="text-sm text-text-muted">{when}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </Card>
      <div className="rounded-(--radius-lg) border border-border bg-surface shadow-card">
        <Row name="We answer a request within" line="Working days. Staff see the day when they send it." value={value.answerDays} most={ANSWER_DAYS_MAX} unit="day" onChange={(n) => change({ answerDays: n })} />
      </div>
      {error ? <ErrorBox>{error.fields.deadlines ?? error.message}</ErrorBox> : null}
      <div className="flex gap-2">
        <button type="submit" className={button()} disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" className={button({ variant: "secondary" })} disabled={pending} onClick={() => change(kept)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
