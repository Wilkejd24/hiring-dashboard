"use client";

import { useRef, useState } from "react";
import { FilePlus, ImagePlus, Link as LinkIcon } from "@/components/icons/icons";
import { button, input } from "@/components/controls/styles";
import { acceptFor, type Spot } from "@/data/communications/attachment-kinds";
import { LINK_MAX } from "@/data/communications/attachment-model";
import { DraftCard } from "./draft-card";
import type { Attachments } from "./use-attachments";

const add = "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-(--radius) border border-dashed border-accent bg-accent-soft px-3 text-center text-sm font-semibold text-accent";

/** Story 22.13: the cards of one spot, and the two ways to add to it. `fields`: what the server said was wrong. */
export function SpotEditor({ spot, attachments, fields = {} }: { spot: Spot; attachments: Attachments; fields?: Record<string, string> }) {
  const { drafts, problems, typed } = attachments;
  // A spot that moved on the form still shows an address typed and not yet added.
  const [pasting, setPasting] = useState(() => typed[spot] !== "");
  const picker = useRef<HTMLInputElement>(null);
  const mine = drafts.filter((d) => d.spot === spot);
  const problem = problems[spot] || fields[`attachments-${spot}`];
  const Icon = spot === "inspiration" ? ImagePlus : FilePlus;
  const addLink = () => attachments.addLink(spot);

  return (
    <div className="flex flex-col gap-3" data-testid={`spot-${spot}`}>
      {mine.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {mine.map((d) => (
            <DraftCard key={d.key} draft={d} problem={fields[`attachment-${d.id}`]} note={(v) => attachments.note(d, v)} remove={() => attachments.remove(d)} retry={() => attachments.retry(d)} />
          ))}
        </ul>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={add} onClick={() => picker.current?.click()}>
          <Icon size={18} className="shrink-0" />
          <span>
            {spot === "inspiration" ? "Add a picture" : "Add a file"}
            {spot === "inspiration" ? <span className="max-[759px]:sr-only"> or file</span> : null}
          </span>
        </button>
        <button type="button" className={add} aria-expanded={pasting} onClick={() => setPasting(true)}>
          <LinkIcon size={18} className="shrink-0" />
          Paste a link
        </button>
      </div>
      <input
        ref={picker}
        type="file"
        multiple
        accept={acceptFor(spot)}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid={`pick-${spot}`}
        onChange={(e) => {
          attachments.addFiles(spot, [...(e.target.files ?? [])]);
          // The same file may be picked again after it was taken out.
          e.target.value = "";
        }}
      />
      {pasting ? (
        <div className="flex flex-wrap gap-2">
          <input
            className={`${input} min-h-11 min-w-0 flex-1 basis-48 text-base`}
            aria-label="The link"
            inputMode="url"
            autoFocus
            value={typed[spot]}
            maxLength={LINK_MAX}
            placeholder="https://"
            onChange={(e) => attachments.type(spot, e.target.value)}
            onKeyDown={(e) => {
              // Enter here adds the link; it does not send the form.
              if (e.key !== "Enter") return;
              e.preventDefault();
              addLink();
            }}
          />
          <button type="button" className={`${button({ variant: "secondary" })} min-h-11`} onClick={addLink}>
            Add link
          </button>
        </div>
      ) : null}
      {problem ? (
        <span role="alert" className="text-[13px] font-semibold text-danger-text">
          {problem}
        </span>
      ) : null}
    </div>
  );
}
