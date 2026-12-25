"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Calendar, ClipboardCheck, Ellipsis, Megaphone, Palette, Video } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button, input, textarea } from "@/app/ui/styles";
import { isDay, longDay, monthDay } from "@/src/communications/days";
import { AUDIENCE_MAX, REQUEST_NOTE_MAX, WHAT_MAX, type RequestInput } from "@/src/communications/model";
import type { Deadlines } from "@/src/communications/deadlines";
import { LINE_MAX, LINES_MAX, NEED_LABELS, NEEDS, noticeFor, questionsFor, readyBy, tellFrom, type Answers, type Need, type Question, type RequestWhen } from "@/src/communications/request";
import { ErrorBox, useChanged, useUnsavedGuard } from "../../roles/ui";
import { useSave } from "../use-save";
import { changeRequestAction, sendRequestAction } from "./actions";

const noChange = () => () => {};

const field = "flex min-w-0 flex-col gap-1.5";
const name = "text-sm font-semibold";
const quiet = "text-[13px] font-normal text-text-muted";
const tall = `${input} min-h-12 text-base`;
const pill = "relative inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent";
const on = "border-accent bg-accent-soft text-accent";
const off = "border-border-strong bg-surface text-text";
const over = "absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-[inherit] opacity-0";

type Change = (key: string, change: (was: Answers) => Partial<Answers>) => void;

const ICON = { tell: Megaphone, design: Palette, signup: ClipboardCheck, video: Video, other: Ellipsis } as const;

function Problem({ text }: { text?: string }) {
  return text ? (
    <span role="alert" className="text-[13px] font-semibold text-danger-text">
      {text}
    </span>
  ) : null;
}

/** The one form everything starts from: only what is picked asks more. */
export function AskForm({ today, deadlines, people, start, editing, event }: { today: string; deadlines: Deadlines; people: { id: string; name: string }[]; start: RequestInput; editing?: { id: string; stamp: string }; event?: { name: string; time: string; place: string } | null }) {
  const router = useRouter();
  const [value, setValue] = useState(start);
  const { save, pending, error, fixed } = useSave();
  useUnsavedGuard(useChanged(value) && !pending, editing ? "Discard your changes to this request?" : "Discard this unsaved request?");
  const [tries, setTries] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const set = <K extends keyof RequestInput>(key: K, v: RequestInput[K]) => {
    fixed(key, ...(key === "when" ? ["date"] : []));
    setValue((was) => ({ ...was, [key]: v }));
  };
  const answer: Change = (key, change) => {
    fixed(key);
    setValue((was) => ({ ...was, answers: { ...was.answers, ...change(was.answers) } }));
  };
  const fields = error?.fields ?? {};
  const answers: Answers = { ...value.answers, when: value.when };
  const date = value.when === "date" && isDay(value.date) ? value.date : null;
  const handles = people.length > 0;
  // Until the page is live a press would send the form the browser's own way and lose it.
  const live = useSyncExternalStore(noChange, () => true, () => false);

  // The form can be long: go to the first thing to put right.
  const failed = error !== null;
  useEffect(() => {
    if (failed && tries > 0) form.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: "center" });
  }, [failed, tries]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTries((n) => n + 1);
    if (editing) save(() => changeRequestAction(editing.id, editing.stamp, value), null, () => router.push("/communications/requests?saved=1"));
    else save(() => sendRequestAction(value), null, (data) => router.push(handles ? `/communications/requests/${data.id}` : "/communications/requests?sent=1"));
  }

  return (
    <form ref={form} onSubmit={submit} noValidate className="mx-auto flex w-full max-w-[820px] flex-col gap-5">
      <div className="flex items-baseline justify-between gap-3">
        <h1>{editing ? "Change your request" : event ? event.name : "New request"}</h1>
        <Link data-cancel href={editing ? `/communications/requests/${editing.id}` : event ? "/communications/calendar" : "/communications/requests"} className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          Cancel
        </Link>
      </div>
      {event ? (
        <p className="m-0 flex items-center gap-2.5 rounded-(--radius) bg-accent-soft px-4 py-3 text-sm font-semibold text-accent-soft-text" data-testid="from-event">
          <Calendar size={18} className="shrink-0" />
          {event.time && event.place ? "The name, date, time and place are" : event.time ? "The name, date and time are" : event.place ? "The name, date and place are" : "The name and date are"} filled in from Planning Center.
        </p>
      ) : null}

      <div className={`grid gap-5 ${handles ? "min-[760px]:grid-cols-2" : ""}`}>
        <label className={field}>
          <span className={name}>What is it for?</span>
          <input className={tall} value={value.what} maxLength={WHAT_MAX} placeholder="Soup Supper" onChange={(e) => set("what", e.target.value)} aria-invalid={fields.what ? true : undefined} />
          <Problem text={fields.what} />
        </label>
        {handles ? (
          <label className={field}>
            <span className={name}>Who asked?</span>
            <select className={tall} value={value.askedBy} onChange={(e) => set("askedBy", e.target.value)}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <Problem text={fields.askedBy} />
          </label>
        ) : null}
      </div>

      <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
        <legend className={`mb-1.5 ${name}`}>When is it?</legend>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["date", "On a date"],
              ["unsure", "Not sure yet"],
              ["none", "Not an event"],
            ] as [RequestWhen, string][]
          ).map(([key, label]) => (
            <label key={key} className={`${pill} ${value.when === key ? on : off}`}>
              <input type="radio" name="when" className={over} checked={value.when === key} onChange={() => set("when", key)} />
              {label}
            </label>
          ))}
        </div>
        {value.when === "date" ? (
          <div className="grid gap-4 min-[760px]:grid-cols-3">
            <label className={field}>
              <span className={name}>Date</span>
              <input type="date" className={tall} value={value.date} min={editing ? undefined : today} onChange={(e) => set("date", e.target.value)} aria-invalid={fields.date ? true : undefined} />
              <Problem text={fields.date} />
            </label>
            {(
              [
                ["time", "What time?", "5:00 PM"],
                ["place", "Where is it?", "Fellowship hall"],
              ] as const
            ).map(([key, label, example]) => (
              <label key={key} className={field}>
                <span className={name}>{label}</span>
                <input className={tall} value={value.answers[key]} maxLength={LINE_MAX} placeholder={example} onChange={(e) => answer(key, () => ({ [key]: e.target.value }))} />
                <Problem text={fields[key]} />
              </label>
            ))}
          </div>
        ) : null}
      </fieldset>

      <label className={field}>
        <span className={name}>Who is it for?</span>
        <input className={tall} value={value.audience} maxLength={AUDIENCE_MAX} placeholder="Families with young kids" onChange={(e) => set("audience", e.target.value)} aria-invalid={fields.audience ? true : undefined} />
        <Problem text={fields.audience} />
      </label>

      <fieldset className="m-0 border-0 p-0">
        <legend className={`mb-1.5 ${name}`}>
          What do you need? <span className={quiet}>Pick all that fit</span>
        </legend>
        <div className="grid grid-cols-2 gap-2 min-[760px]:grid-cols-5">
          {NEEDS.map((need) => {
            const Icon = ICON[need];
            const picked = answers.needs.includes(need);
            return (
              <label key={need} className={`${pill} min-h-20 flex-col justify-center gap-1.5 rounded-(--radius-lg)! px-2! text-center ${picked ? on : off}`}>
                <input type="checkbox" className={over} checked={picked} onChange={() => answer("needs", (was) => ({ needs: picked ? was.needs.filter((n) => n !== need) : NEEDS.filter((n) => n === need || was.needs.includes(n)) }))} />
                <Icon size={20} />
                {NEED_LABELS[need]}
              </label>
            );
          })}
        </div>
        <Problem text={fields.needs} />
      </fieldset>

      {answers.needs.map((need) => {
        const Icon = ICON[need];
        return (
          <section key={need} aria-label={NEED_LABELS[need]} className="flex flex-col gap-4 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card min-[760px]:p-5" data-testid={`need-${need}`}>
            <h2 className="m-0 flex items-center gap-2 text-lg">
              <Icon size={20} className="text-accent" />
              {NEED_LABELS[need]}
            </h2>
            {need === "signup" ? <p className="m-0 text-sm">Please don’t make your own in Planning Center. The office will make it and send you the link.</p> : null}
            <div className="grid gap-4 min-[760px]:grid-cols-2">
              {questionsFor(need, value.when).map((q) => (
                <div key={q.key} className={q.kind === "line" || q.kind === "day" ? "min-w-0" : "min-w-0 min-[760px]:col-span-2"}>
                  <Ask question={q} answers={answers} today={editing ? undefined : today} problem={fields[q.key]} answer={answer} />
                </div>
              ))}
            </div>
            <HowEarly need={need} answers={answers} date={date} today={today} deadlines={deadlines} />
          </section>
        );
      })}

      {start.note ? (
        <label className={field}>
          <span className={name}>Your note</span>
          <textarea className={textarea} rows={3} value={value.note} maxLength={REQUEST_NOTE_MAX} onChange={(e) => set("note", e.target.value)} />
          <Problem text={fields.note} />
        </label>
      ) : null}

      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={answers.readOver} onChange={(e) => answer("readOver", () => ({ readOver: e.target.checked }))} />
        Someone else has read this over
      </label>

      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <button type="submit" className={`${button()} min-h-12 text-base max-[759px]:w-full min-[760px]:self-start min-[760px]:px-8`} disabled={pending || !live}>
        {pending ? "Sending…" : editing ? "Save changes" : handles ? "Add request" : "Send request"}
      </button>
    </form>
  );
}

/** One question: how to think about it above the box, and an example inside or under it. */
function Ask({ question: q, answers, today, problem, answer }: { question: Question; answers: Answers; today?: string; problem?: string; answer: Change }) {
  const label = (
    <span className={name}>
      {q.label} {q.aside ? <span className={quiet}>{q.aside}</span> : null}
    </span>
  );
  const hint = q.hint ? <span className={quiet}>{q.hint}</span> : null;
  const write = (key: string, v: string) => answer(key, (was) => ({ text: { ...was.text, [key]: v } }));

  if (q.kind === "one" || q.kind === "many") {
    const options = q.options ?? [];
    const picked = q.kind === "many" ? (answers.lists[q.key] ?? []) : [answers.text[q.key]];
    const full = q.kind === "many" && q.most !== undefined && picked.length >= q.most;
    return (
      <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
        <legend className="mb-1.5">{label}</legend>
        {hint}
        <div className="flex flex-wrap gap-2">
          {options.map((o) => {
            const chosen = picked.includes(o.id);
            const blocked = full && !chosen;
            return (
              <label key={o.id} className={`${pill} ${chosen ? on : off} ${blocked ? "opacity-60" : ""}`}>
                <input
                  type={q.kind === "many" ? "checkbox" : "radio"}
                  name={q.key}
                  className={over}
                  checked={chosen}
                  disabled={blocked}
                  onChange={() =>
                    q.kind === "many" ? answer(q.key, (was) => ({ lists: { ...was.lists, [q.key]: chosen ? picked.filter((p) => p !== o.id) as string[] : ([...picked, o.id] as string[]) } })) : write(q.key, o.id)
                  }
                />
                {o.label}
              </label>
            );
          })}
        </div>
        <Problem text={problem} />
      </fieldset>
    );
  }
  const value = answers.text[q.key] ?? "";
  const invalid = problem ? true : undefined;
  return (
    <label className={field}>
      {label}
      {hint}
      {q.kind === "lines" ? (
        <textarea className={`${textarea} text-base`} rows={2} value={value} maxLength={LINES_MAX} onChange={(e) => write(q.key, e.target.value)} aria-invalid={invalid} />
      ) : q.kind === "day" ? (
        <input type="date" className={tall} value={value} min={today} onChange={(e) => write(q.key, e.target.value)} aria-invalid={invalid} />
      ) : (
        <input className={tall} value={value} maxLength={LINE_MAX} onChange={(e) => write(q.key, e.target.value)} aria-invalid={invalid} />
      )}
      {q.example ? <span className={quiet}>Like: {q.example}</span> : null}
      <Problem text={problem} />
    </label>
  );
}

/** Whether there is time enough, said kindly. It never stops anyone. */
function HowEarly({ need, answers, date, today, deadlines }: { need: Need; answers: Answers; date: string | null; today: string; deadlines: Deadlines }) {
  const notice = noticeFor(need, answers, date, today, deadlines);
  if (!notice) return null;
  // Before a kind is picked there is no telling how long it takes.
  if ((need === "design" && !answers.text.size) || (need === "video" && !answers.text.videoKind)) return null;
  if (notice.late) {
    return (
      <p role="status" className="m-0 rounded-(--radius) bg-warning-bg px-4 py-3 text-sm text-warning-text" data-testid="how-early">
        We ask for {notice.weeks === 1 ? "1 week" : `${notice.weeks} weeks`}
        {notice.season ? `, and one more around ${notice.season}` : ""}. {monthDay(notice.safe)} is safer than {monthDay(notice.needed)}. You can still send it.
      </p>
    );
  }
  const by = need === "tell" ? null : readyBy(need, answers, date, today, deadlines);
  const from = tellFrom(answers, date, today, deadlines);
  return (
    <p role="status" className="m-0 text-sm text-text-muted" data-testid="how-early">
      {need === "tell"
        ? answers.text.tellFrom ? "That gives us plenty of time." : from ? `If you leave this blank, we’ll plan on starting around ${longDay(from)}.` : null
        : by ? `We’ll aim to have it ready by ${longDay(by)}${answers.needs.includes("tell") ? ", before we start telling people" : ""}.` : null}
    </p>
  );
}
