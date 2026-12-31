import { Fragment } from "react";
import { button } from "@/components/controls/styles";
import { kindOf, type Need } from "@/data/communications/kinds";
import { questionsFor, type Answers } from "@/data/communications/request";
import type { Change } from "./ask-fields";
import { AskFile } from "./ask-file";
import { Ask } from "./ask-question";
import type { Attachments } from "./attach/use-attachments";
import { KIND_ICON } from "./kind-icons";

type Props = {
  need: Need;
  answers: Answers;
  answer: Change;
  attachments: Attachments;
  fields: Record<string, string>;
  today?: string;
  /** Takes an added kind off; the one picked first has none. */
  takeOff?: () => void;
  /** Whether a spot's files are asked for here. The additional ones are shown in one place only. */
  holds: (key: string) => boolean;
  /** Inspiration put there before the design became a change stays in sight. */
  inspired: boolean;
};

/** Story 22.16: one kind's own questions. */
export function KindSection({ need, answers, answer, attachments, fields, today, takeOff, holds, inspired }: Props) {
  const { name, icon } = kindOf(need);
  const Icon = KIND_ICON[icon];
  return (
    <section aria-label={name} className="flex flex-col gap-4 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card min-[760px]:p-5" data-testid={`need-${need}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 flex items-center gap-2 text-lg">
          <Icon size={20} className="text-accent" />
          {name}
        </h2>
        {takeOff ? (
          <button type="button" className={`${button({ variant: "ghost" })} min-h-11`} onClick={takeOff}>
            Take it off<span className="sr-only">: {name}</span>
          </button>
        ) : null}
      </div>
      {need === "signup" ? <p className="m-0 text-sm">Please don’t make your own in Planning Center. The office will make it and send you the link.</p> : null}
      <div className="grid gap-4 min-[760px]:grid-cols-2">
        {questionsFor(need, answers).map((q) => {
          if (q.kind === "file") {
            if (!holds(q.key)) return null;
            return (
              <Fragment key={q.key}>
                <div className="min-w-0 min-[760px]:col-span-2">
                  <AskFile question={q} ticked={answers.text[q.key] === "yes"} answer={answer} attachments={attachments} fields={fields} />
                </div>
                {q.key === "haveFiles" && inspired ? (
                  <div className="min-w-0 min-[760px]:col-span-2">
                    <AskFile question={{ kind: "file", key: "inspirationFiles", spot: "inspiration", label: "Inspiration" }} ticked={false} answer={answer} attachments={attachments} fields={fields} />
                  </div>
                ) : null}
              </Fragment>
            );
          }
          return (
            <div key={q.key} className={q.kind === "line" || (q.kind === "day" && q.key !== "printBy") ? "min-w-0" : "min-w-0 min-[760px]:col-span-2"}>
              <Ask question={q} answers={answers} today={today} problem={fields[q.key]} answer={answer} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
