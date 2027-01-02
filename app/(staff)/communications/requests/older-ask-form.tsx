"use client";

import { Fragment } from "react";
import { ClipboardCheck, Ellipsis, Megaphone, Palette, Video } from "@/components/icons/icons";
import { textarea } from "@/components/controls/styles";
import { SPOTS } from "@/data/communications/attachment-kinds";
import type { ShownAttachment } from "@/data/communications/attachment-model";
import { isDay } from "@/data/communications/days";
import { AUDIENCE_MAX, REQUEST_NOTE_MAX, WHAT_MAX, type RequestInput } from "@/data/communications/model";
import type { Deadlines } from "@/data/communications/deadlines";
import { LINE_MAX, OLDER_LABELS, OLDER_NEEDS, questionsFor, type Question, type RequestWhen } from "@/data/communications/request";
import { ErrorBox } from "@/components/forms/form-messages";
import { field, grows, name, off, on, over, pill, Problem, quiet, tall } from "./ask-fields";
import { Ask } from "./ask-question";
import { ExtraSpot, InspirationSpot, OneWeHaveSpot } from "./attach/form-spots";
import { HowEarly } from "./how-early";
import { FormTitle, ReadOver, SendButton, WhoAsked } from "./request-frame";
import { useRequestForm } from "./use-request-form";

const ICON = { tell: Megaphone, design: Palette, signup: ClipboardCheck, video: Video, other: Ellipsis } as const;
// An older request holds only the needs that form had.
type OlderNeed = keyof typeof ICON;

/** The form before story 22.16, for changing a request that was sent with it: same questions, same words. */
export function OlderAskForm({ today, deadlines, people, start, editing, event, attached }: {
  attached?: ShownAttachment[]; today: string; deadlines: Deadlines; people: { id: string; name: string }[]; start: RequestInput; editing?: { id: string; stamp: string }; event?: { name: string; time: string; place: string } | null }) {
  const handles = people.length > 0;
  const { value, set, answer, answers, attachments, error, fields, pending, live, form, submit } = useRequestForm({
    start,
    editing,
    attached,
    handles,
    // Inspiration belongs to "Design something": unpicked, what was put there is not sent for.
    spotsFor: (answers) => (answers.needs.includes("design") ? SPOTS : ["extra"]),
  });
  const date = value.when === "date" && isDay(value.date) ? value.date : null;
  // For a change the one spot moves into "Design something"; inspiration already put there stays in sight.
  const changing = answers.needs.includes("design") && answers.text.make === "change";
  const inspired = attachments.drafts.some((d) => d.spot === "inspiration") || attachments.typed.inspiration !== "";
  const inspiration = (
    <div className="min-w-0 min-[760px]:col-span-2">
      <InspirationSpot attachments={attachments} fields={fields} />
    </div>
  );
  return (
    <form ref={form} onSubmit={submit} noValidate className="mx-auto flex w-full max-w-[820px] flex-col gap-5">
      <FormTitle editing={editing} event={event} />

      <div className={`grid gap-5 ${handles ? "min-[760px]:grid-cols-2" : ""}`}>
        <label className={field}>
          <span className={name}>What is it for?</span>
          <input className={tall} value={value.what} maxLength={WHAT_MAX} placeholder="Soup Supper" onChange={(e) => set("what", e.target.value)} aria-invalid={fields.what ? true : undefined} />
          <Problem text={fields.what} />
        </label>
        {handles ? <WhoAsked people={people} value={value.askedBy} change={(id) => set("askedBy", id)} problem={fields.askedBy} /> : null}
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
          {OLDER_NEEDS.map((need) => {
            const Icon = ICON[need];
            const picked = answers.needs.includes(need);
            return (
              <label key={need} className={`${pill} min-h-20 flex-col justify-center gap-1.5 rounded-(--radius-lg)! px-2! text-center ${picked ? on : off}`}>
                <input type="checkbox" className={over} checked={picked} onChange={() => answer("needs", (was) => ({ needs: picked ? was.needs.filter((n) => n !== need) : OLDER_NEEDS.filter((n) => n === need || was.needs.includes(n)) }))} />
                <Icon size={20} />
                {OLDER_LABELS[need]}
              </label>
            );
          })}
        </div>
        <Problem text={fields.needs} />
      </fieldset>

      {(answers.needs as OlderNeed[]).map((need) => {
        const Icon = ICON[need];
        return (
          <section key={need} aria-label={OLDER_LABELS[need]} className="flex flex-col gap-4 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card min-[760px]:p-5" data-testid={`need-${need}`}>
            <h2 className="m-0 flex items-center gap-2 text-lg">
              <Icon size={20} className="text-accent" />
              {OLDER_LABELS[need]}
            </h2>
            {need === "signup" ? <p className="m-0 text-sm">Please don’t make your own in Planning Center. The office will make it and send you the link.</p> : null}
            <div className="grid gap-4 min-[760px]:grid-cols-2">
              {questionsFor(need, answers).filter((q) => !q.retired && q.kind !== "file").map((q) => (
                <Fragment key={q.key}>
                  <div className={q.kind === "line" || q.kind === "day" ? "min-w-0" : "min-w-0 min-[760px]:col-span-2"}>
                    <Ask question={q as Exclude<Question, { kind: "file" }>} answers={answers} today={editing ? undefined : today} problem={fields[q.key]} answer={answer} />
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

      <ReadOver checked={answers.readOver} change={(readOver) => answer("readOver", () => ({ readOver }))} />

      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <SendButton uploading={attachments.uploading} pending={pending} live={live} editing={!!editing} handles={handles} />
    </form>
  );
}
