"use client";

import { useState } from "react";
import { Download, ExternalLink } from "@/components/icons/icons";
import { button, iconButton, link as linkStyle } from "@/components/controls/styles";
import { opensInPlace } from "@/data/communications/attachment-kinds";
import type { ShownAttachment } from "@/data/communications/attachment-model";
import { ErrorBox } from "@/components/forms/form-messages";
import { useSave } from "@/components/forms/use-save";
import { removeAttachmentAction } from "../actions";
import { Tile } from "./tile";

/** Story 22.13: one attachment on the request: the note first, what it is under it. */
export function AttachmentRow({ item }: { item: ShownAttachment }) {
  const [asking, setAsking] = useState(false);
  const { save, pending, error } = useSave();
  const file = `/communications/requests/files/${item.id}`;
  // A link opens where it goes; a file opens here only when a browser can show it safely.
  const open = item.link ?? (item.mediaType && opensInPlace(item.mediaType) ? file : null);
  const newTab = { target: "_blank", rel: "noopener noreferrer" };
  const main = item.note || item.name;

  return (
    <li className="flex flex-col gap-2 px-4 py-3" data-testid="attachment">
      <div className="flex items-center gap-3">
        <Tile id={item.id} link={!!item.link} hasSmall={item.hasSmall} />
        <div className="flex min-w-0 flex-1 flex-col text-sm">
          {open ? (
            <a href={open} {...newTab} className={`break-words font-semibold ${linkStyle}`}>
              {main}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            <span className="break-words font-semibold">{main}</span>
          )}
          {item.note ? <span className="truncate text-[13px] text-text-muted">{item.name}</span> : null}
          {item.added ? <span className="text-[13px] text-text-muted">{item.added}</span> : null}
          {item.canRemove && !asking ? (
            <button type="button" className={`${linkStyle} min-h-11 cursor-pointer self-start border-0 bg-transparent p-0 text-[13px]`} onClick={() => setAsking(true)}>
              Remove<span className="sr-only"> {item.name}</span>
            </button>
          ) : null}
        </div>
        {item.link ? (
          <a href={item.link} {...newTab} className={`${iconButton({ variant: "ghost" })} shrink-0`} aria-label={`Open ${item.name} (opens in a new tab)`}>
            <ExternalLink size={18} />
          </a>
        ) : (
          <a href={file} download={item.name} className={`${iconButton({ variant: "ghost" })} shrink-0`} aria-label={`Download ${item.name}`}>
            <Download size={18} />
          </a>
        )}
      </div>
      {asking ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Remove ${item.name}?`}>
          <span className="text-sm font-semibold">Remove this?</span>
          <button type="button" autoFocus disabled={pending} className={button({ variant: "danger", size: "sm" })} onClick={() => save(() => removeAttachmentAction(item.id), "Removed")}>
            Yes, remove
          </button>
          <button type="button" disabled={pending} className={button({ variant: "secondary", size: "sm" })} onClick={() => setAsking(false)}>
            Keep
          </button>
        </div>
      ) : null}
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
    </li>
  );
}
