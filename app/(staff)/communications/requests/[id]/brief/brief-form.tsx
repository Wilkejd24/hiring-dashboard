"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, ExternalLink } from "@/components/icons/icons";
import { button, input, textarea } from "@/components/controls/styles";
import type { Brief } from "@/data/access/communications-brief";
import { BRIEF_NAMES, BRIEF_TEXT_MAX, DESIGN_STATE_NAMES, FILE_TYPES, SIZES, type BriefValues } from "@/data/communications/design";
import { monthDay } from "@/data/communications/days";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { saveBriefAction } from "../../actions";
import { useSave } from "@/components/forms/use-save";
import { DraftedAnswer } from "./drafted-answer";
import { QuestionsCard } from "./questions-card";
import { useDraft } from "./use-draft";

const tall = `${input} min-h-11 text-base`;
const area = `${textarea} text-base`;

export function BriefForm({ brief }: { brief: Brief }) {
  const [values, setValues] = useState(brief.values);
  const [draft, setDraft] = useState(brief.work.draft);
  const [failed, setFailed] = useState(false);
  const { save, pending, error } = useSave();
  const { design, work } = brief;
  useUnsavedGuard(useChanged({ values, draft }) && !pending, "Discard your changes to this brief?");
  const router = useRouter();
  const back = `/communications/requests/${brief.requestId}`;
  const set = <K extends keyof BriefValues>(key: K, v: BriefValues[K]) => setValues((was) => ({ ...was, [key]: v }));
  const fields = error?.fields ?? {};
  const ai = useDraft({ brief, values, setDescription: (words) => set("description", words), draft, setDraft });
  const questions = design.state === "to_send" ? (draft?.questions ?? []) : [];

  const copy = async (text: string, name: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setFailed(false);
      announceSaved(`Copied: ${name}`);
    } catch {
      setFailed(true);
    }
  };
  const copyButton = (key: keyof BriefValues, text: string) => (
    <button type="button" disabled={text === ""} className={`${button({ variant: "secondary", size: "sm" })} shrink-0 self-start`} onClick={() => copy(text, BRIEF_NAMES[key])}>
      <Copy size={14} />
      Copy<span className="sr-only">: {BRIEF_NAMES[key]}</span>
    </button>
  );
  const problem = (key: string) =>
    fields[key] ? (
      <span role="alert" className="text-[13px] text-danger-text">
        {fields[key]}
      </span>
    ) : null;

  /** Once there is a draft, what it could not touch says so, until someone changes it. */
  const word = (key: "title" | "content") => (draft && !work.touched.includes(key) && values[key] === brief.values[key] ? "Word for word from the request" : "");
  const typed = (key: "title" | "content" | "audience" | "inspiration", rows: number, note = "") => (
    <Question name={BRIEF_NAMES[key]} id={`brief-${key}`} note={note}>
      <div className="flex items-start gap-2">
        {rows === 1 ? (
          <input id={`brief-${key}`} className={tall} value={values[key]} maxLength={BRIEF_TEXT_MAX} onChange={(e) => set(key, e.target.value)} />
        ) : (
          <textarea id={`brief-${key}`} className={area} rows={rows} value={values[key]} maxLength={BRIEF_TEXT_MAX} onChange={(e) => set(key, e.target.value)} />
        )}
        {copyButton(key, values[key])}
      </div>
      {problem(key)}
    </Question>
  );
  const dated = (key: "firstDraftOn" | "finalOn") => (
    <Question name={BRIEF_NAMES[key]} id={`brief-${key}`}>
      <div className="flex items-start gap-2">
        <input id={`brief-${key}`} type="date" className={tall} value={values[key]} onChange={(e) => set(key, e.target.value)} />
        {/* Their form takes year/month/day. */}
        {copyButton(key, values[key].replaceAll("-", "/"))}
      </div>
      {problem(key)}
    </Question>
  );
  const yesNo = (key: "finalized" | "bleeds" | "stockPhotos") => (
    <div className="px-4 py-3">
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="float-left mb-1.5 w-full p-0 text-sm font-semibold">{BRIEF_NAMES[key]}</legend>
      <div className="clear-left flex gap-2">
        {([true, false] as const).map((v) => (
          <label key={String(v)} className={`flex min-h-11 min-w-24 cursor-pointer items-center justify-center gap-2 rounded-(--radius) border px-4 text-sm font-semibold ${values[key] === v ? "border-accent bg-accent-soft text-accent-soft-text" : "border-border bg-surface"}`}>
            <input type="radio" name={key} className="accent-accent" checked={values[key] === v} onChange={() => set(key, v)} />
            {v ? "Yes" : "No"}
          </label>
        ))}
      </div>
    </fieldset>
    </div>
  );
  const ticks = (key: "sizes" | "fileTypes", all: readonly string[]) => (
    <div className="px-4 py-3">
    <fieldset className="m-0 flex flex-col border-0 p-0">
      <legend className="float-left mb-1 w-full p-0 text-sm font-semibold">{BRIEF_NAMES[key]}</legend>
      <div className="clear-left grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-3">
        {all.map((option) => (
          <label key={option} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-accent"
              checked={values[key].includes(option)}
              onChange={(e) => set(key, all.filter((x) => (x === option ? e.target.checked : values[key].includes(x))))}
            />
            {option}
          </label>
        ))}
      </div>
    </fieldset>
    </div>
  );

  return (
    <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_300px] min-[1100px]:grid-rows-[auto_1fr]">
      <form
        id="brief-form"
        className="min-w-0 min-[1100px]:row-span-2"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          // Save waits for the draft.
          if (ai.drafting) return;
          save(() => saveBriefAction(design.jobId, { version: design.version, values, draft: draft ?? undefined }), "Saved", () => router.push(back));
        }}
      >
        <div className="divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid="brief">
          {typed("title", 1, word("title"))}
          {yesNo("finalized")}
          {typed("content", 4, word("content"))}
          {dated("firstDraftOn")}
          {dated("finalOn")}
          {ticks("sizes", SIZES)}
          {yesNo("bleeds")}
          {typed("audience", 1)}
          {typed("inspiration", 2)}
          <DraftedAnswer
            value={values.description}
            onChange={(words) => set("description", words)}
            drafting={work.drafting}
            draft={ai}
            canPutBack={design.state === "to_send" && draft?.before !== undefined && draft.before !== values.description}
            copy={copyButton("description", values.description)}
            problem={problem("description")}
          />
          {ticks("fileTypes", FILE_TYPES)}
          {yesNo("stockPhotos")}
          <p className="m-0 px-4 py-3 text-sm text-text-muted">Uploads: add any files on their site. The person who asked doesn’t see this page.</p>
        </div>
      </form>
      {/* On a narrow screen the questions come before Save; on a wide one, under it. */}
      {questions.length > 0 ? (
        <div className="min-w-0 min-[1100px]:col-start-2 min-[1100px]:row-start-2">
          <QuestionsCard requestId={brief.requestId} asker={brief.asker} canAsk={brief.canAsk} questions={questions} onChange={(next) => setDraft({ ...draft, questions: next })} again={work.drafting === "ready" ? ai.start : null} drafting={ai.drafting} />
        </div>
      ) : null}
      <aside className={`flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card min-[1100px]:col-start-2 min-[1100px]:row-start-1 ${questions.length > 0 ? "" : "min-[1100px]:sticky min-[1100px]:top-4"}`}>
        <h2 className="m-0 text-base">{design.state === "to_send" ? `Send by ${monthDay(design.sendBy)}` : DESIGN_STATE_NAMES[design.state]}</h2>
        {design.tooLate ? <p className="m-0 text-sm">It is too late for the usual dates. The ones here are the earliest that leave the design team enough time.</p> : null}
        {failed ? <ErrorBox>Couldn’t copy. Select the words and copy them by hand.</ErrorBox> : null}
        {error ? <ErrorBox>{error.message}</ErrorBox> : null}
        <button type="submit" form="brief-form" disabled={pending || ai.drafting} className={`${button()} min-h-11`}>
          {pending ? "Saving…" : "Save"}
        </button>
        {brief.designUrl ? (
          <a href={brief.designUrl} target="_blank" rel="noopener" className={`${button({ variant: "secondary" })} min-h-11`}>
            <ExternalLink size={16} />
            Open their form<span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : null}
      </aside>
    </div>
  );
}

function Question({ name, id, note, children }: { name: string; id: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <label htmlFor={id} className="text-sm font-semibold">
          {name}
        </label>
        {note ? <span className="text-[13px] text-text-muted">{note}</span> : null}
      </div>
      {children}
    </div>
  );
}
