"use client";

import { useState } from "react";
import { Copy } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { link as linkStyle } from "@/components/controls/styles";
import type { DesignView } from "@/data/access/communications-design";
import { monthDay } from "@/data/communications/days";
import { BRIEF_NAMES, type BriefValues } from "@/data/communications/design";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";

/** Each answer in the order of the design team's form, with its own copy button. */
export function BriefRows({ design, values, above }: { design: DesignView; values: BriefValues; above?: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  const yesNo = (v: boolean | null) => (v === null ? "" : v ? "Yes" : "No");
  const rows: [keyof BriefValues, string, string?][] = [
    ["title", values.title],
    ["finalized", yesNo(values.finalized)],
    ["content", values.content],
    // Their form takes year/month/day.
    ["firstDraftOn", monthDay(values.firstDraftOn), values.firstDraftOn.replaceAll("-", "/")],
    ["finalOn", monthDay(values.finalOn), values.finalOn.replaceAll("-", "/")],
    ["sizes", values.sizes.join(", ")],
    ["bleeds", yesNo(values.bleeds)],
    ["audience", values.audience],
    ["inspiration", values.inspiration],
    ["description", values.description],
    ["fileTypes", values.fileTypes.join(", ")],
    ["stockPhotos", yesNo(values.stockPhotos)],
  ];
  const open = rows.filter(([, words]) => words === "").map(([key]) => BRIEF_NAMES[key]);
  const copy = async (words: string, name: string) => {
    try {
      await navigator.clipboard.writeText(words);
      setFailed(false);
      announceSaved(`Copied: ${name}`);
    } catch {
      setFailed(true);
    }
  };
  return (
    <div data-testid="brief-rows">
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0 text-sm font-semibold">Ready for the design team’s form</h3>
        <Link href={`/communications/requests/${design.requestId}/brief`} className={`${linkStyle} inline-flex min-h-11 items-center text-sm`}>
          Edit<span className="sr-only"> the brief</span>
        </Link>
      </div>
      {above}
      <ul className="m-0 list-none divide-y divide-divider border-t border-divider p-0">
        {rows
          .filter(([, words]) => words !== "")
          .map(([key, words, copied]) => (
            <li key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 py-1.5 text-sm">
              <div className="min-w-0 py-1">
                <span className="block text-[13px] text-text-muted">{BRIEF_NAMES[key]}</span>
                <span className="block whitespace-pre-wrap break-words">{words}</span>
              </div>
              <button type="button" className="grid size-11 place-items-center rounded-(--radius) border-0 bg-transparent text-text-muted hover:bg-surface-subtle" onClick={() => copy(copied ?? words, BRIEF_NAMES[key])}>
                <Copy size={16} />
                <span className="sr-only">Copy: {BRIEF_NAMES[key]}</span>
              </button>
            </li>
          ))}
      </ul>
      {open.length > 0 ? <p className="m-0 border-t border-divider pt-2 text-[13px] text-text-muted">Not answered yet: {open.join(" · ")}</p> : null}
      {failed ? <ErrorBox>Couldn’t copy. Select the words and copy them by hand.</ErrorBox> : null}
    </div>
  );
}
