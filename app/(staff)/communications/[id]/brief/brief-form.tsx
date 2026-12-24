"use client";

import { useState } from "react";
import { Callout } from "@/app/ui/callout";
import { Copy, ExternalLink } from "@/app/ui/icons";
import { button, input, textarea } from "@/app/ui/styles";
import type { Brief } from "@/src/access/communications-design";
import { BRIEF_NAMES, BRIEF_TEXT_MAX, DESIGN_STATE_NAMES, FILE_TYPES, SIZES, type BriefValues } from "@/src/communications/design";
import { monthDay } from "@/src/communications/days";
import { announceSaved, ErrorBox } from "../../../roles/ui";
import { refreshBriefAction, saveBriefAction } from "../../actions";
import { useSave } from "../../use-save";
import { TooLate } from "../design-card";

const tall = `${input} min-h-11 text-base`;
const area = `${textarea} text-base`;

export function BriefForm({ brief }: { brief: Brief }) {
  const [values, setValues] = useState(brief.values);
  const [failed, setFailed] = useState(false);
  const { save, pending, error } = useSave();
  const { card, itemId } = brief;
  const set = <K extends keyof BriefValues>(key: K, v: BriefValues[K]) => setValues((was) => ({ ...was, [key]: v }));
  const fields = error?.fields ?? {};
  const unsaved = JSON.stringify(values) !== JSON.stringify(brief.values);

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

  const typed = (key: "title" | "content" | "audience" | "inspiration" | "description", rows: number) => (
    <Question name={BRIEF_NAMES[key]} id={`brief-${key}`}>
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
    <form
      className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_300px]"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save(() => saveBriefAction(itemId, { version: card.version, values }), "Saved");
      }}
    >
      <div className="flex min-w-0 flex-col gap-3">
        {brief.stale.length > 0 ? (
          <Callout tone="warning" title="The item has changed">
            <p className="m-0">New for: {brief.stale.map((k) => BRIEF_NAMES[k]).join(", ")}. What you typed stays.</p>
            <button type="button" disabled={pending || unsaved} className={`${button({ variant: "secondary", size: "sm" })} mt-2`} onClick={() => save(() => refreshBriefAction(itemId, card.version), "Brought up to date")}>
              Refresh what I haven’t changed
            </button>
            {unsaved ? <p className="m-0 mt-1 text-[13px]">Save first.</p> : null}
          </Callout>
        ) : null}
        <div className="divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid="brief">
          {typed("title", 1)}
          {yesNo("finalized")}
          {typed("content", 4)}
          {dated("firstDraftOn")}
          {dated("finalOn")}
          {ticks("sizes", SIZES)}
          {yesNo("bleeds")}
          {typed("audience", 1)}
          {typed("inspiration", 2)}
          {typed("description", 4)}
          {ticks("fileTypes", FILE_TYPES)}
          {yesNo("stockPhotos")}
          <p className="m-0 px-4 py-3 text-sm text-text-muted">Uploads: add any files on their site. Notes on the item are not copied in.</p>
        </div>
      </div>
      <aside className="flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card min-[1100px]:sticky min-[1100px]:top-4">
        <h2 className="m-0 text-base">{card.state === "to_send" ? `Send by ${monthDay(card.sendBy)}` : DESIGN_STATE_NAMES[card.state]}</h2>
        <p className="m-0 text-sm text-text-muted">
          They need 3 working days for a first draft and 2 more for changes. The first piece goes out {monthDay(card.firstOut)}.
        </p>
        {card.tooLate ? <TooLate card={card} /> : null}
        {failed ? <ErrorBox>Couldn’t copy. Select the words and copy them by hand.</ErrorBox> : null}
        {error ? <ErrorBox>{error.message}</ErrorBox> : null}
        {card.designUrl ? (
          <a href={card.designUrl} target="_blank" rel="noopener" className={`${button({ variant: "secondary" })} min-h-11`}>
            <ExternalLink size={16} />
            Open the design site<span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : null}
        <button type="submit" disabled={pending} className={`${button({ variant: card.state === "to_send" ? "secondary" : "primary" })} min-h-11`}>
          {pending ? "Saving…" : "Save"}
        </button>
        {card.state === "to_send" ? (
          <button type="button" disabled={pending} className={`${button()} min-h-11 text-base`} onClick={() => save(() => saveBriefAction(itemId, { version: card.version, values, state: "with_design" }), "Marked as sent")}>
            I’ve sent it
          </button>
        ) : null}
      </aside>
    </form>
  );
}

function Question({ name, id, children }: { name: string; id: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 px-4 py-3">
      <label htmlFor={id} className="text-sm font-semibold">
        {name}
      </label>
      {children}
    </div>
  );
}
