import { X } from "@/components/icons/icons";
import { button, iconButton, textarea } from "@/components/controls/styles";
import { ATTACHMENT_NOTE_MAX } from "@/data/communications/attachment-model";
import { Tile } from "./tile";
import type { Draft } from "./drafts";

/** Nothing is asked about a file to print. */
const ASK: Record<Draft["spot"], { label: string; example: string } | null> = {
  print: null,
  inspiration: { label: "What do you like about it?", example: "The colors, the lettering, the feel…" },
  extra: { label: "What is it for?", example: "Use this layout, follow these colors…" },
};

/** Story 22.13: one picked file or pasted link on a form, with its note. */
export function DraftCard({ draft, problem, note, remove, retry }: { draft: Draft; problem?: string; note: (value: string) => void; remove: () => void; retry: () => void }) {
  const ask = ASK[draft.spot];
  const wrong = draft.problem ?? problem;
  return (
    <li className="flex gap-3 rounded-(--radius) border border-border p-3 min-[760px]:p-4" data-testid="draft">
      <Tile id={draft.id} link={!!draft.link} hasSmall={draft.hasSmall} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0 truncate pt-1 text-[13px] text-text-muted">{draft.name}</span>
          {draft.keep ? null : (
            <button type="button" className={`${iconButton({ variant: "ghost" })} -mt-1 -mr-1 shrink-0`} aria-label={`Remove ${draft.name}`} onClick={remove}>
              <X size={18} />
            </button>
          )}
        </div>
        {draft.state === "ready" && ask ? (
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>
              {ask.label} <span className="text-[13px] font-normal text-text-muted">Optional</span>
              <span className="sr-only">: {draft.name}</span>
            </span>
            <textarea className={`${textarea} field-sizing-content resize-none text-base`} rows={1} value={draft.note} maxLength={ATTACHMENT_NOTE_MAX} placeholder={ask.example} onChange={(e) => note(e.target.value.replace(/\n/g, " "))} aria-invalid={problem ? true : undefined} />
          </label>
        ) : null}
        {draft.state === "sending" ? (
          <span role="status" className="text-sm text-text-muted">
            Adding…
          </span>
        ) : null}
        {wrong ? (
          <span role="alert" className="text-[13px] font-semibold text-danger-text">
            {wrong}
          </span>
        ) : null}
        {draft.state === "failed" && draft.file ? (
          <button type="button" className={`${button({ variant: "secondary", size: "sm" })} self-start`} onClick={retry}>
            Try again<span className="sr-only">: {draft.name}</span>
          </button>
        ) : null}
      </div>
    </li>
  );
}
