"use client";

import { textarea } from "@/components/controls/styles";
import { ErrorBox } from "@/components/forms/form-messages";
import { basicsFor } from "@/data/communications/basics";
import type { ShownAttachment } from "@/data/communications/attachment-model";
import { REQUEST_NOTE_MAX, type RequestInput } from "@/data/communications/model";
import type { Need } from "@/data/communications/kinds";
import { AskBasics } from "./ask-basics";
import { AskFile } from "./ask-file";
import { field, grows, name, Problem, quiet } from "./ask-fields";
import { KindAlso } from "./kind-also";
import { KindBar } from "./kind-bar";
import { KindSection } from "./kind-section";
import { KindTable } from "./kind-table";
import { FormTitle, ReadOver, SendButton, WhoAsked, type FromEvent } from "./request-frame";
import { useKinds } from "./use-kinds";
import { useRequestForm } from "./use-request-form";

/** Files of no one question are asked for at the end by these. */
const WITH_FILES: readonly Need[] = ["tell", "signup", "video", "event", "other"];

type Props = {
  today: string;
  people: { id: string; name: string }[];
  start: RequestInput;
  editing?: { id: string; stamp: string };
  event?: FromEvent | null;
  attached?: ShownAttachment[];
};

/** Story 22.16: the one form everything starts from. It opens on the kind, and asks only what that kind needs. */
export function AskForm({ today, people, start, editing, event, attached }: Props) {
  const handles = people.length > 0;
  const { value, set, answer, answers, attachments, error, fields, pending, live, form, submit } = useRequestForm({
    start,
    editing,
    attached,
    handles,
    // What was put in the spot of a kind since taken off is not sent for.
    spotsFor: ({ needs }) => ["extra", ...(needs.includes("design") ? (["inspiration"] as const) : []), ...(needs.includes("print") ? (["print"] as const) : [])],
  });
  const kinds = useKinds(answers.needs, answer);
  const { needs } = answers;
  const asks = basicsFor(needs, value.when, Boolean(event) || (Boolean(editing) && start.date !== ""));
  const min = editing ? undefined : today;
  // The additional attachments are asked for once: with the one we have, with the website's files, or at the end.
  const changing = needs.includes("design") && answers.text.make === "change";
  const web = !changing && needs.includes("web");
  const atEnd = !changing && !web && (needs.some((n) => WITH_FILES.includes(n)) || attachments.drafts.some((d) => d.spot === "extra") || attachments.typed.extra !== "");
  const holds = (key: string) => key !== "webFiles" || web;
  const inspired = attachments.drafts.some((d) => d.spot === "inspiration") || attachments.typed.inspiration !== "";

  return (
    <form ref={form} onSubmit={submit} noValidate className="mx-auto flex w-full max-w-[820px] flex-col gap-5">
      <FormTitle editing={editing} event={event} focusRef={kinds.title} />
      {kinds.picking ? (
        <KindTable pick={kinds.pick} problem={fields.needs} />
      ) : (
        <>
          <KindBar need={answers.first && needs.includes(answers.first) ? answers.first : needs[0]!} change={kinds.change} />
          <AskBasics
            value={value}
            set={set}
            answer={answer}
            fields={fields}
            asks={asks}
            today={min}
            askedBy={handles ? <WhoAsked people={people} value={value.askedBy} change={(id) => set("askedBy", id)} problem={fields.askedBy} /> : null}
          />
          {needs.map((need, i) => (
            <KindSection key={need} need={need} answers={answers} answer={answer} attachments={attachments} fields={fields} today={min} holds={holds} inspired={inspired} takeOff={i > 0 ? () => kinds.takeOff(need) : undefined} />
          ))}
          <KindAlso needs={needs} add={kinds.add} />
          <label className={field}>
            <span className={name}>
              Anything else we should know? <span className={quiet}>If there is something</span>
            </span>
            <textarea className={`${textarea} ${grows} text-base`} rows={2} value={value.note} maxLength={REQUEST_NOTE_MAX} onChange={(e) => set("note", e.target.value)} />
            <Problem text={fields.note} />
          </label>
          {atEnd ? <AskFile question={{ kind: "file", key: "haveFiles", spot: "extra", label: "Files to go with it", aside: "If you have any" }} ticked={false} answer={answer} attachments={attachments} fields={fields} /> : null}
          <ReadOver checked={answers.readOver} change={(readOver) => answer("readOver", () => ({ readOver }))} />
          {error ? <ErrorBox>{error.fields ? "Some answers are missing. Look for the red words above." : error.message}</ErrorBox> : null}
          <SendButton uploading={attachments.uploading} pending={pending} live={live} editing={!!editing} handles={handles} />
        </>
      )}
    </form>
  );
}
