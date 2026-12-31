"use client";

import { useState } from "react";
import { button, input, textarea } from "@/components/controls/styles";
import type { RequestView, YesInput } from "@/data/access/communications-answers";
import { REASON_MAX } from "@/data/communications/model";
import { JOB_NAMES, jobsFor, readyBy } from "@/data/communications/request";
import { wouldLike } from "@/data/communications/request-words";
import { ErrorBox } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { useSave } from "@/components/forms/use-save";
import { askTheAskerAction, declineRequestAction, sayYesAction } from "./actions";
import { Problem } from "./ask-fields";
import { list, PlanFields } from "./plan-fields";

const UNSAVED = "Discard your unsaved answer?";
/** Story 22.6: how big it is fills in where it goes; change what you like, then answer. */
export function AnswerForm({ view }: { view: RequestView }) {
  const { today, answers, date, asker, mine } = view;
  const { people } = view.answering!;
  const telling = answers.needs.includes("tell");
  const first = asker.split(" ")[0]!;
  const [value, setValue] = useState<YesInput>(() => ({
    level: 0,
    placeIds: [],
    when: answers.when === "none" ? "ongoing" : "event",
    date: answers.when === "none" ? (answers.text.tellFrom ?? today) : "",
    weeks: "4",
    jobs: jobsFor(answers).map((kind) => ({ kind, ownerId: view.me, dueOn: readyBy(kind, answers, date, today, view.deadlines) ?? "" })),
    line: "",
  }));
  const [other, setOther] = useState<"ask" | "decline" | null>(null);
  const yes = useSave();
  useUnsavedGuard(useChanged({ ...value, placeIds: [...value.placeIds].sort() }) && !yes.pending, UNSAVED);
  const setJob = (kind: string, patch: Partial<YesInput["jobs"][number]>) => {
    yes.fixed(`${kind}-${"ownerId" in patch ? "owner" : "due"}`);
    setValue((was) => ({ ...was, jobs: was.jobs.map((j) => (j.kind === kind ? { ...j, ...patch } : j)) }));
  };
  const fields = yes.error?.fields ?? {};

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
        {telling && wouldLike(answers) ? (
          <p className="m-0 text-sm" data-testid="would-like">
            {mine ? "You" : first} would like: {wouldLike(answers)}.
          </p>
        ) : null}
        {telling ? (
          <PlanFields
            view={view}
            value={value}
            fields={fields}
            change={(patch, ...touched) => {
              yes.fixed(...touched);
              setValue((was) => ({ ...was, ...patch }));
            }}
          />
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
          <textarea className={textarea} rows={2} value={value.line} maxLength={REASON_MAX} onChange={(e) => {
            yes.fixed("line");
            setValue((was) => ({ ...was, line: e.target.value }));
          }} />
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
