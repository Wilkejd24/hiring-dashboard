"use client";

import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Calendar, ClipboardCheck, Ellipsis, Megaphone, Palette, Video } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { button, textarea } from "@/components/controls/styles";
import { SPOTS } from "@/data/communications/attachment-kinds";
import type { ShownAttachment } from "@/data/communications/attachment-model";
import { isDay } from "@/data/communications/days";
import { AUDIENCE_MAX, REQUEST_NOTE_MAX, WHAT_MAX, type RequestInput } from "@/data/communications/model";
import type { Deadlines } from "@/data/communications/deadlines";
import { LINE_MAX, NEED_LABELS, NEEDS, questionsFor, type Answers, type RequestWhen } from "@/data/communications/request";
import { ErrorBox } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { useSave } from "@/components/forms/use-save";
import { changeRequestAction, sendRequestAction } from "./actions";
import { field, grows, name, off, on, over, pill, Problem, quiet, tall, type Change } from "./ask-fields";
import { Ask } from "./ask-question";
import { ExtraSpot, InspirationSpot, OneWeHaveSpot } from "./attach/form-spots";
import { useAttachments } from "./attach/use-attachments";
import { HowEarly } from "./how-early";

const noChange = () => () => {};

const ICON = { tell: Megaphone, design: Palette, signup: ClipboardCheck, video: Video, other: Ellipsis } as const;

/** The one form everything starts from: only what is picked asks more. */
export function AskForm({ today, deadlines, people, start, editing, event, attached }: {
  attached?: ShownAttachment[]; today: string; deadlines: Deadlines; people: { id: string; name: string }[]; start: RequestInput; editing?: { id: string; stamp: string }; event?: { name: string; time: string; place: string } | null }) {
  const router = useRouter();
  const [value, setValue] = useState(start);
  const { save, pending, error, fixed } = useSave();
  const attachments = useAttachments(attached);
  useUnsavedGuard(useChanged([value, attachments.holds]) && !pending, editing ? "Discard your changes to this request?" : "Discard this unsaved request?");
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
  // For a change the one spot moves into "Design something"; inspiration already put there stays in sight.
  const changing = answers.needs.includes("design") && answers.text.make === "change";
  const inspired = attachments.drafts.some((d) => d.spot === "inspiration") || attachments.typed.inspiration !== "";
  const inspiration = (
    <div className="min-w-0 min-[760px]:col-span-2">
      <InspirationSpot attachments={attachments} fields={fields} />
    </div>
  );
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
    // Inspiration belongs to "Design something": unpicked, what was put there is not sent for.
    const spots = answers.needs.includes("design") ? SPOTS : (["extra"] as const);
    const attached = attachments.collect(spots);
    if (!attached) return;
    const input = { ...value, attachments: attached };
    if (editing) save(() => changeRequestAction(editing.id, editing.stamp, input), null, () => router.push("/communications/requests?saved=1"));
    else save(() => sendRequestAction(input), null, (data) => router.push(handles ? `/communications/requests/${data.id}` : "/communications/requests?sent=1"));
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
              {questionsFor(need, answers).filter((q) => !q.retired).map((q) => (
                <Fragment key={q.key}>
                  <div className={q.kind === "line" || q.kind === "day" ? "min-w-0" : "min-w-0 min-[760px]:col-span-2"}>
                    <Ask question={q} answers={answers} today={editing ? undefined : today} problem={fields[q.key]} answer={answer} />
                  </div>
                  {q.key === "look" ? inspiration : null}
                  {q.key === "fix" ? (
                    <>
                      <div className="min-w-0 min-[760px]:col-span-2">
                        <OneWeHaveSpot attachments={attachments} fields={fields} />
                      </div>
                      {inspired ? inspiration : null}
                    </>
                  ) : null}
                </Fragment>
              ))}
            </div>
            <HowEarly need={need} answers={answers} date={date} today={today} deadlines={deadlines} />
          </section>
        );
      })}

      {start.note ? (
        <label className={field}>
          <span className={name}>Your note</span>
          <textarea className={`${textarea} ${grows}`} rows={3} value={value.note} maxLength={REQUEST_NOTE_MAX} onChange={(e) => set("note", e.target.value)} />
          <Problem text={fields.note} />
        </label>
      ) : null}

      {changing ? null : <ExtraSpot attachments={attachments} fields={fields} />}

      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={answers.readOver} onChange={(e) => answer("readOver", () => ({ readOver: e.target.checked }))} />
        Someone else has read this over
      </label>

      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <button type="submit" className={`${button()} min-h-12 text-base max-[759px]:w-full min-[760px]:self-start min-[760px]:px-8`} disabled={pending || !live || attachments.uploading}>
        {attachments.uploading ? "Adding your files…" : pending ? "Sending…" : editing ? "Save changes" : handles ? "Add request" : "Send request"}
      </button>
    </form>
  );
}
