"use client";

// One emailed reply from the candidate in the activity list.

import { Chip } from "@/components/display/chip";
import { useState } from "react";
import type { ReplyItem } from "@/data/access/messages";
import { fileSizeLabel } from "@/data/comms/attachment-limits";
import { splitReply } from "@/data/comms/reply-split";
import { formatDayTime } from "@/components/formatting/format";
import { BASE } from "./message-chip-class";

/**
 * Epic 16, story 3: a candidate's emailed reply. The text is theirs and untrusted: it is put on the page as plain
 * text only, so no markup, link or picture in it does anything.
 */
export function ReplyRow({ reply: r }: { reply: ReplyItem }) {
  const [shown, setShown] = useState(r.isNew);
  const bodyId = `reply-body-${r.id}`;
  const { reply, quoted } = splitReply(r.body);
  const kept = r.files.filter((f) => f.documentId);
  const notKept = r.files.filter((f) => !f.documentId);
  return (
    <li className="border-t border-divider py-3 first:border-t-0" data-testid="reply">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${BASE} border-divider bg-porcelain text-espresso`}>{r.automatic ? "Automatic answer" : "Reply"}</span>
        <b className="break-words text-base" data-testid="reply-subject">
          {r.subject || "(no subject)"}
        </b>
        {r.isNew ? <Chip variant="accent">New</Chip> : null}
      </div>
      <p className="mt-1 break-all text-[13px] font-semibold text-text-muted">
        From {r.fromEmail || "an unknown address"} · <span className="tabular-nums">{formatDayTime(r.receivedAt)}</span>
      </p>
      {r.otherAddress ? (
        <p className="mt-1 text-sm" data-testid="reply-other-address">
          This isn&apos;t the email address on file.
        </p>
      ) : null}
      {kept.length > 0 ? (
        <p className="mt-1 break-all text-sm text-text-muted" data-testid="reply-files">
          Added to Documents: {kept.map((f) => `${f.fileName} (${fileSizeLabel(f.sizeBytes)})`).join(", ")}
        </p>
      ) : null}
      {notKept.length > 0 ? (
        <p className="mt-1 break-all text-sm" data-testid="reply-files-not-kept">
          Not kept: {notKept.map((f) => `${f.fileName} (${f.refused})`).join(", ")}
        </p>
      ) : null}
      <button
        type="button"
        className="mt-1 min-h-9 px-0 text-[13px] font-semibold text-charcoal underline underline-offset-4 hover:decoration-2 max-[759px]:min-h-11"
        aria-expanded={shown}
        aria-controls={bodyId}
        onClick={() => setShown((v) => !v)}
      >
        {shown ? "Hide reply" : "Show reply"}
      </button>
      {shown ? (
        <div id={bodyId} className="mt-1">
          <p className="whitespace-pre-wrap break-words border-l-2 border-divider pl-2 text-base" data-testid="reply-body">
            {reply}
          </p>
          {quoted ? (
            <details data-testid="reply-earlier">
              <summary className="min-h-9 content-center text-[13px] font-semibold text-charcoal underline underline-offset-4 hover:decoration-2 max-[759px]:min-h-11">
                Show earlier email
              </summary>
              <p className="whitespace-pre-wrap break-words border-l-2 border-divider pl-2 text-sm text-text-muted">{quoted}</p>
            </details>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
