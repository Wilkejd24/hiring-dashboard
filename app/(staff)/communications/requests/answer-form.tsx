"use client";

import { useState } from "react";
import { button, input, textarea } from "@/components/controls/styles";
import type { RequestView, YesInput } from "@/data/access/communications-answers";
import { chosenPlaces, planDates } from "@/data/communications/dates";
import { isDay, monthDay } from "@/data/communications/days";
import { LEVEL_NAMES, LEVELS, REASON_MAX, WEEKS_MAX, type Level, type Timing } from "@/data/communications/model";
import { JOB_KINDS, JOB_NAMES, readyBy } from "@/data/communications/request";
import { ErrorBox } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { useSave } from "@/components/forms/use-save";
import { askTheAskerAction, declineRequestAction, sayYesAction } from "./actions";

const UNSAVED = "Discard your unsaved answer?";
const pill = "relative inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent";
const on = "border-accent bg-accent-soft text-accent";
const off = "border-border-strong bg-surface text-text";
const over = "absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-[inherit] opacity-0";
const list = "m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card";

function Problem({ text }: { text?: string }) {
  return text ? (
    <span role="alert" className="text-[13px] font-semibold text-danger-text">
      {text}
    </span>
  ) : null;
}

/** Who plans it, by level, as the church's policy has it. */
const plannedBy = (level: number, asker: string) =>
  level === 1 ? "Communications plans this one." : level === 2 ? `You and ${asker} plan this one together.` : `${asker} plans this one, with your help.`;

/** Story 22.6: how big it is fills in where it goes; change what you like, then answer. */
export function AnswerForm({ view }: { view: RequestView }) {
  const { today, answers, date, asker, mine } = view;
  const { places, people, taken } = view.answering!;
  const telling = answers.needs.includes("tell");
  const first = asker.split(" ")[0]!;
  const [value, setValue] = useState<YesInput>(() => ({
    level: 0,
    placeIds: [],
    when: answers.when === "none" ? "ongoing" : "event",
    date: answers.when === "none" ? (answers.text.tellFrom ?? today) : "",
    weeks: "4",
    jobs: JOB_KINDS.filter((k) => answers.needs.includes(k)).map((kind) => ({ kind, ownerId: view.me, dueOn: readyBy(kind, answers, date, today, view.deadlines) ?? "" })),
    line: "",
  }));
  const [other, setOther] = useState<"ask" | "decline" | null>(null);
  const yes = useSave();
  useUnsavedGuard(useChanged({ ...value, placeIds: [...value.placeIds].sort() }) && !yes.pending, UNSAVED);
  const set = <K extends keyof YesInput>(key: K, v: YesInput[K]) => {
    yes.fixed(...(key === "placeIds" ? ["places"] : key === "line" ? ["line"] : ["eventDate", "startDate", "weeks"]));
    setValue((was) => ({ ...was, [key]: v }));
  };
  const setJob = (kind: string, patch: Partial<YesInput["jobs"][number]>) => {
    yes.fixed(`${kind}-${"ownerId" in patch ? "owner" : "due"}`);
    setValue((was) => ({ ...was, jobs: was.jobs.map((j) => (j.kind === kind ? { ...j, ...patch } : j)) }));
  };
  const fields = yes.error?.fields ?? {};

  const level = LEVELS.find((l) => l === value.level);
  const weeks = Number(value.weeks);
  const day = date ?? value.date;
  const timing: Timing | null = !isDay(day) ? null : date !== null || value.when === "event" ? { kind: "event", date: day } : Number.isInteger(weeks) && weeks >= 1 && weeks <= WEEKS_MAX ? { kind: "ongoing", start: day, weeks } : null;
  const daysOf = (placeId: string): string[] | null => {
    if (!level || !timing) return null;
    // The other ticked places count too: the featured email takes a day from the short one.
    const ids = value.placeIds.includes(placeId) ? value.placeIds : [...value.placeIds, placeId];
    return planDates(chosenPlaces(places, level as Level, ids), timing, level as Level, today).find((p) => p.placeId === placeId)?.days ?? [];
  };

  return (
    <div className="flex flex-col gap-5" data-testid="answer">
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          yes.save(() => sayYesAction(view.id, view.stamp, value), "Answered");
        }}
      >
        {telling ? (
          <>
            {date === null ? (
              <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
                <legend className="mb-1.5 text-base font-semibold">When is it?</legend>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["event", "On a date"],
                      ["ongoing", "Ongoing"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className={`${pill} ${value.when === key ? on : off}`}>
                      <input type="radio" name="answer-when" className={over} checked={value.when === key} onChange={() => set("when", key)} />
                      {label}
                    </label>
                  ))}
                </div>
                <div className="flex flex-wrap gap-3">
                  <label className="flex flex-col gap-1.5 text-sm font-semibold">
                    {value.when === "event" ? "Date" : "Start telling people"}
                    <input type="date" className={input} min={today} value={value.date} onChange={(e) => set("date", e.target.value)} />
                  </label>
                  {value.when === "ongoing" ? (
                    <label className="flex flex-col gap-1.5 text-sm font-semibold">
                      How many weeks
                      <input className={input} inputMode="numeric" value={value.weeks} onChange={(e) => set("weeks", e.target.value)} />
                    </label>
                  ) : null}
                </div>
                <Problem text={fields.eventDate ?? fields.startDate ?? fields.weeks} />
              </fieldset>
            ) : null}

            <fieldset className="m-0 border-0 p-0">
              <legend className="mb-2 text-base font-semibold">How big is it?</legend>
              <div className="flex flex-wrap gap-2">
                {LEVELS.map((l) => (
                  <label key={l} className={`${pill} ${value.level === l ? on : off}`}>
                    <input type="radio" name="level" className={over} checked={value.level === l} onChange={() => {
                        yes.fixed("level", "places");
                        setValue((was) => ({ ...was, level: l, placeIds: places.filter((p) => (p.weeks[l] ?? 0) > 0).map((p) => p.id) }));
                      }} />
                    {l} · {LEVEL_NAMES[l].name}
                  </label>
                ))}
              </div>
              <p className="m-0 mt-2 text-sm text-text-muted">{level ? `${LEVEL_NAMES[level].line} ${mine ? "" : plannedBy(level, first)}` : "This fills in the usual places. You can change them."}</p>
              <Problem text={fields.level} />
            </fieldset>

            {level ? (
              <fieldset className="m-0 border-0 p-0" data-testid="answer-places">
                <legend className="mb-2 text-base font-semibold">Where it goes</legend>
                {answers.text.tellFrom ? <p className="m-0 mb-2 text-sm text-text-muted">{mine ? "You" : first} asked to start on {monthDay(answers.text.tellFrom)}.</p> : null}
                <ul className={list}>
                  {places.map((p) => {
                    const ticked = value.placeIds.includes(p.id);
                    const days = daysOf(p.id);
                    const full = p.spots === null ? [] : (days ?? []).filter((d) => (taken[p.id]?.[d] ?? 0) >= p.spots!);
                    return (
                      <li key={p.id}>
                        <label className="flex min-h-12 cursor-pointer flex-wrap items-center gap-x-3 px-4 py-2 text-sm">
                          <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={ticked} onChange={() => set("placeIds", ticked ? value.placeIds.filter((x) => x !== p.id) : [...value.placeIds, p.id])} />
                          <span className={`min-w-0 flex-1 ${ticked ? "font-semibold" : "text-text-muted"}`}>{p.name}</span>
                          <span className="text-text-muted">{days === null ? "" : days.length === 0 ? "No day left before it" : days.length === 1 ? monthDay(days[0]!) : `From ${monthDay(days[0]!)}`}</span>
                          {ticked && full.length > 0 ? <span className="basis-full pl-8 text-[13px] text-warning-text">Already full on {full.map(monthDay).join(", ")}. It will go over.</span> : null}
                        </label>
                      </li>
                    );
                  })}
                </ul>
                <Problem text={fields.places} />
              </fieldset>
            ) : null}
          </>
        ) : null}

        {value.jobs.length > 0 ? (
          <section aria-labelledby="who-does-what" className="flex flex-col gap-2">
            <h2 id="who-does-what" className="m-0 text-base">
              Who does what
            </h2>
            <ul className={list}>
              {value.jobs.map((j) => (
                <li key={j.kind} className="flex flex-wrap items-end gap-3 px-4 py-3" data-testid={`answer-job-${j.kind}`}>
                  <div className="min-w-0 flex-1 basis-40 self-center">
                    <p className="m-0 font-semibold">{JOB_NAMES[j.kind]}</p>
                    {j.kind === "signup" ? <p className="m-0 text-[13px] text-text-muted">The office makes it in Planning Center</p> : null}
                  </div>
                  <label className="flex flex-1 basis-40 flex-col gap-1 text-[13px] font-semibold">
                    <span>
                      Who<span className="sr-only"> does {JOB_NAMES[j.kind]}</span>
                    </span>
                    <select className={input} value={j.ownerId} onChange={(e) => setJob(j.kind, { ownerId: e.target.value })}>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <Problem text={fields[`${j.kind}-owner`]} />
                  </label>
                  <label className="flex flex-1 basis-40 flex-col gap-1 text-[13px] font-semibold">
                    <span>
                      Ready by<span className="sr-only">: {JOB_NAMES[j.kind]}</span>
                    </span>
                    <input type="date" className={input} min={today} value={j.dueOn} onChange={(e) => setJob(j.kind, { dueOn: e.target.value })} />
                    <Problem text={fields[`${j.kind}-due`]} />
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <label className="flex flex-col gap-1.5 text-base font-semibold">
          <span>
            {mine ? "A line to go with it" : `A line to ${first}`} <span className="text-[13px] font-normal text-text-muted">Optional</span>
          </span>
          <textarea className={textarea} rows={2} value={value.line} maxLength={REASON_MAX} onChange={(e) => set("line", e.target.value)} />
          <Problem text={fields.line} />
        </label>

        {yes.error ? <ErrorBox>{yes.error.message}</ErrorBox> : null}
        {other === null ? (
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={yes.pending} className={`${button()} min-h-11 px-6 text-base`}>
              {yes.pending ? "Saving…" : "Say yes"}
            </button>
            {mine ? null : (
              <button type="button" disabled={yes.pending} className={`${button({ variant: "secondary" })} min-h-11`} onClick={() => setOther("ask")}>
                Ask {first} something
              </button>
            )}
            <button type="button" disabled={yes.pending} className={`${button({ variant: "secondary" })} min-h-11`} onClick={() => setOther("decline")}>
              Not this time
            </button>
          </div>
        ) : null}
      </form>
      {other ? <Other key={other} kind={other} view={view} first={first} close={() => setOther(null)} /> : null}
    </div>
  );
}

function Other({ kind, view, first, close }: { kind: "ask" | "decline"; view: RequestView; first: string; close: () => void }) {
  const [words, setWords] = useState("");
  const { save, pending, error } = useSave();
  useUnsavedGuard(words.trim() !== "" && !pending, UNSAVED);
  const problem = error?.fields.note ?? error?.fields.reason;
  return (
    <form
      noValidate
      className="flex flex-col gap-2 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => (kind === "ask" ? askTheAskerAction(view.id, view.stamp, words) : declineRequestAction(view.id, view.stamp, words)), kind === "ask" ? "Question sent" : "Answer sent", close);
      }}
    >
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {kind === "ask" ? `What do you need to know from ${first}?` : `Why not this time? ${view.mine ? "" : `${first} will see this.`}`}
        <textarea className={textarea} rows={3} value={words} maxLength={REASON_MAX} autoFocus onChange={(e) => setWords(e.target.value)} aria-invalid={problem ? true : undefined} />
      </label>
      <Problem text={problem} />
      {error && !problem ? <ErrorBox>{error.message}</ErrorBox> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={button()}>
          {pending ? "Saving…" : kind === "ask" ? "Send the question" : "Say not this time"}
        </button>
        <button type="button" disabled={pending} className={button({ variant: "ghost" })} onClick={close}>
          Back
        </button>
      </div>
    </form>
  );
}
