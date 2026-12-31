import type { Question } from "@/data/communications/request";
import { name, Problem, quiet, Required, type Change } from "./ask-fields";
import { SpotEditor } from "./attach/spot-editor";
import type { Attachments } from "./attach/use-attachments";

type Props = { question: Extract<Question, { kind: "file" }>; ticked: boolean; answer: Change; attachments: Attachments; fields: Record<string, string> };

/** Story 22.16: a question answered with files or links, or with the box that says they are not needed. */
export function AskFile({ question: q, ticked, answer, attachments, fields }: Props) {
  const tick = q.tick;
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5">
        <span className={name}>
          {q.label} {q.needed ? <Required /> : null} {q.aside ? <span className={quiet}>{q.aside}</span> : null}
        </span>
      </legend>
      <SpotEditor spot={q.spot} attachments={attachments} fields={fields} />
      {tick ? (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
          <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={ticked} onChange={(e) => answer(`attachments-${q.spot}`, (was) => ({ text: { ...was.text, [q.key]: e.target.checked ? "yes" : "" } }))} />
          {tick}
        </label>
      ) : null}
      <Problem text={fields[q.key]} />
    </fieldset>
  );
}
