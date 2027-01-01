// One question on the application form that asks for video links: a row for each video.

import { useEffect, useRef, useState } from "react";
import { FieldError } from "@/components/assessments/field-error";
import { control as input, labelClass as label } from "@/components/assessments/field-styles";
import { secondaryButton, textButton } from "@/components/controls/styles";
import { videoField } from "@/data/hiring/answer-fields";
import type { FormQuestion } from "@/data/hiring/setup-definition";
import { DEFAULT_VIDEOS, VIDEO_ROW_NOTE_MAX } from "@/data/hiring/setup-text";
import type { Fields } from "./check-application";
import { Required } from "./required-mark";

export function VideoQuestion({
  question,
  fields,
  describedBy,
  onRemoveRow,
}: {
  question: FormQuestion;
  fields: Fields;
  describedBy: (key: string, hint?: string) => string | undefined;
  /** The field names that left with a row, so their messages leave the summary too. */
  onRemoveRow: (keys: string[]) => void;
}) {
  const max = question.maxVideos ?? DEFAULT_VIDEOS;
  // A row keeps its number while it is on the page, so what is typed in it and its messages stay with it.
  const [rows, setRows] = useState([0]);
  const next = useRef(1);
  const focusRow = useRef<number | null>(null);
  const id = `apply-q-${question.id}`;
  const hint = `${id}-hint`;
  const described = [question.help ? `${id}-help` : null, hint].filter(Boolean).join(" ");

  useEffect(() => {
    if (focusRow.current === null) return;
    document.getElementById(`apply-${videoField(question.id, focusRow.current, "url")}`)?.focus();
    focusRow.current = null;
  }, [rows, question.id]);

  function add() {
    const row = next.current++;
    focusRow.current = row;
    setRows((all) => [...all, row]);
  }

  function remove(row: number) {
    const at = rows.indexOf(row);
    focusRow.current = rows[at - 1] ?? rows[at + 1];
    onRemoveRow([videoField(question.id, row, "url"), videoField(question.id, row, "note")]);
    setRows((all) => all.filter((r) => r !== row));
  }

  return (
    <fieldset className="m-0 min-w-0 border-0 p-0" data-testid="video-question" aria-describedby={question.help ? `${id}-help` : undefined}>
      <legend className={`${label} break-words`}>
        {question.label} {question.required ? <Required /> : <span className="font-normal text-text-muted">(optional)</span>}
        {question.required ? <span className="sr-only">(required)</span> : null}
      </legend>
      {question.help ? (
        <p id={`${id}-help`} className="mb-2 text-sm text-text-muted">
          {question.help}
        </p>
      ) : null}
      <div className="flex flex-col gap-3">
        {rows.map((row, i) => {
          const url = videoField(question.id, row, "url");
          const note = videoField(question.id, row, "note");
          return (
            <div key={row} role="group" aria-label={`Video ${i + 1}`} className="flex flex-col gap-2 border-l-2 border-divider pl-3" data-testid="video-row">
              <div>
                <label htmlFor={`apply-${url}`} className={label}>
                  Link to video {i + 1}
                </label>
                <input
                  id={`apply-${url}`}
                  name={url}
                  type="url"
                  inputMode="url"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-required={question.required && i === 0 ? true : undefined}
                  className={input}
                  aria-invalid={fields[url] ? true : undefined}
                  aria-describedby={describedBy(url, described)}
                />
                <FieldError id={`${url}-error`} message={fields[url]} />
              </div>
              <div>
                <label htmlFor={`apply-${note}`} className={label}>
                  What is this? <span className="font-normal text-text-muted">(optional)</span>
                </label>
                <input id={`apply-${note}`} name={note} type="text" maxLength={VIDEO_ROW_NOTE_MAX} className={input} aria-invalid={fields[note] ? true : undefined} aria-describedby={describedBy(note)} />
                <FieldError id={`${note}-error`} message={fields[note]} />
              </div>
              {rows.length > 1 ? (
                <button type="button" className={`${textButton} -ml-3 min-h-11 self-start`} onClick={() => remove(row)}>
                  Remove video {i + 1}
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      {rows.length < max ? (
        <button type="button" className={`${secondaryButton} mt-3 min-h-11`} onClick={add}>
          + Add another video
        </button>
      ) : null}
      <p id={hint} className="mt-2 text-sm text-text-muted">
        A share link that starts with https://, such as YouTube, Vimeo or Google Drive. Make sure anyone with the link can watch.
      </p>
    </fieldset>
  );
}
