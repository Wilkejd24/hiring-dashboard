"use client";

import { useState } from "react";
import { Callout } from "@/components/display/callout";
import { Chip } from "@/components/display/chip";
import { ExternalLink, Palette, Sparkles } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { button, input, textarea } from "@/components/controls/styles";
import type { DesignView } from "@/data/access/communications-design";
import { DESIGN_STATES, DESIGN_STATE_NAMES, type DesignState } from "@/data/communications/design";
import { monthDay } from "@/data/communications/days";
import { REQUEST_NOTE_MAX } from "@/data/communications/model";
import { ErrorBox } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { useSave } from "@/components/forms/use-save";
import { askForFactsAction, checkFactsAction, markSentAction, setJobDoneAction } from "./actions";
import { BriefRows } from "./brief-rows";
import { DesignFiles } from "./design-files";
import { START_KEY } from "./[id]/brief/use-draft";

const card = "flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card";
const big = "min-h-11 text-base";

/** Story 22.7: the design job up close, for whoever works on it. Drafts are reviewed with the design team, not here. */
export function DesignCard({ design, asker, mine }: { design: DesignView; asker: string; mine: boolean }) {
  const { save, pending, error } = useSave();
  const [open, setOpen] = useState<"done" | "facts" | null>(null);
  const work = design.work!;
  const { state } = design;
  const problem = error?.fields.link;

  return (
    <section aria-labelledby="design-title" className={card} data-testid="design-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="design-title" className="m-0 flex items-center gap-2 text-base">
          <Palette size={18} />
          Design
        </h2>
        {state === "to_send" ? <Chip variant={design.late ? "warning" : "neutral"}>Send by {monthDay(design.sendBy)}</Chip> : null}
        {state === "with_design" ? <Chip variant={design.late ? "warning" : "neutral"}>{design.late ? `Late, was due ${monthDay(design.finalOn)}` : `Due ${monthDay(design.finalOn)}`}</Chip> : null}
        {state === "done" ? <Chip variant="success">Done</Chip> : null}
      </div>
      <Steps state={state} />

      {state === "to_send" ? (
        <>
          {design.tooLate ? (
            <Callout tone="warning" title="Too late for the usual dates">
              If it goes by {monthDay(design.sendBy)}, a first draft could be back {monthDay(design.firstDraftOn)} and the final {monthDay(design.finalOn)}.
            </Callout>
          ) : null}
          <BriefRows design={design} values={work.values} above={work.drafting === "ready" ? <DraftButton design={design} /> : null} />
          <DesignFiles design={design} />
          <div className="flex flex-wrap gap-2">
            {work.designUrl ? (
              <a href={work.designUrl} target="_blank" rel="noopener" className={`${button()} ${big} flex-1`}>
                <ExternalLink size={16} />
                Open their form<span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
            <button type="button" disabled={pending} className={`${button({ variant: work.designUrl ? "secondary" : "primary" })} ${big} flex-1`} onClick={() => save(() => markSentAction(design.jobId, design.version, true), "Marked as sent")}>
              I sent it
            </button>
          </div>
          <p className="m-0 text-xs text-text-muted">Nothing is sent from here. Copy the answers into their form.</p>
        </>
      ) : null}

      {state === "with_design" ? (
        <>
          <p className="m-0 text-sm">
            {design.sentOn ? `Sent ${monthDay(design.sentOn)}. ` : ""}First draft expected {monthDay(design.firstDraftOn)}. Look at drafts and approve them with the design team.
          </p>
          <FactsSaid design={design} asker={asker} />
        </>
      ) : null}

      {state === "done" ? (
        <button type="button" disabled={pending} className={`${button({ variant: "ghost", size: "sm" })} self-start`} onClick={() => save(() => setJobDoneAction(design.jobId, { done: false, link: "" }), "Saved")}>
          Not done yet
        </button>
      ) : open === "done" ? (
        <LinkForm key="done" label="Link to the finished files (optional)" hint={mine ? "Kept with the request." : `${asker} will see it on their request.`} action="Mark it done" pending={pending} problem={problem} submit={(link) => save(() => setJobDoneAction(design.jobId, { done: true, link }), "Marked done", () => setOpen(null))} cancel={() => setOpen(null)} />
      ) : open === "facts" ? (
        <LinkForm key="facts" label="Link to the draft" hint={`${asker} sees it on their Home page and says if the date, time, place and names are right.`} action={`Ask ${asker}`} pending={pending} problem={problem} submit={(link) => save(() => askForFactsAction(design.jobId, design.version, link), "Asked", () => setOpen(null))} cancel={() => setOpen(null)} />
      ) : state === "to_send" ? (
        <button type="button" className={`${button({ variant: "ghost", size: "sm" })} self-start`} onClick={() => setOpen("done")}>
          We made it ourselves
        </button>
      ) : (
        <>
          <button type="button" className={`${button()} ${big}`} onClick={() => setOpen("done")}>
            It’s done
          </button>
          {design.askerChecks && !mine ? (
            <button type="button" className={`${button({ variant: "secondary" })} ${big}`} onClick={() => setOpen("facts")}>
              {design.draftLink ? `Ask ${asker} about a newer draft` : `Ask ${asker} to check the facts`}
            </button>
          ) : null}
        </>
      )}

      {state !== "to_send" ? <DesignFiles design={design} /> : null}

      {state !== "to_send" && design.sentOn ? (
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-accent">What the design team was asked</summary>
          <BriefRows design={design} values={work.values} />
        </details>
      ) : null}
      {state === "with_design" ? (
        <button type="button" disabled={pending} className={`${button({ variant: "ghost", size: "sm" })} self-start`} onClick={() => save(() => markSentAction(design.jobId, design.version, false), "Saved")}>
          It wasn’t sent after all
        </button>
      ) : null}
      {error && !problem ? <ErrorBox>{error.message}</ErrorBox> : null}
    </section>
  );
}

/** Story 22.15: opens the brief's page and starts the draft there. */
function DraftButton({ design }: { design: DesignView }) {
  return (
    <Link href={`/communications/requests/${design.requestId}/brief`} className={`${button({ variant: "secondary" })} ${big} mb-2 w-full`} onClick={() => sessionStorage.setItem(START_KEY, design.jobId)}>
      <Sparkles size={16} />
      Draft the brief with AI
    </Link>
  );
}

function Steps({ state }: { state: DesignState }) {
  const at = DESIGN_STATES.indexOf(state);
  return (
    <ol className="m-0 grid list-none grid-cols-3 gap-1.5 p-0" aria-label="Where the design is">
      {DESIGN_STATES.map((s, i) => (
        <li
          key={s}
          aria-current={i === at ? "step" : undefined}
          className={`border-t-4 pt-1 text-xs font-semibold leading-tight ${i < at || state === "done" ? "border-success-text text-success-text" : i === at ? "border-accent text-accent" : "border-divider text-text-muted"}`}
        >
          {DESIGN_STATE_NAMES[s]}
        </li>
      ))}
    </ol>
  );
}

function DraftLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`${button({ variant: "secondary" })} ${big}`}>
      <ExternalLink size={16} />
      See the draft<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function FactsSaid({ design, asker }: { design: DesignView; asker: string }) {
  if (!design.draftLink) return null;
  if (design.facts === "wrong")
    return (
      <Callout tone="warning" title={`${asker} says something is wrong`}>
        <span className="whitespace-pre-wrap break-words" data-testid="facts">{design.factsNote}</span>
      </Callout>
    );
  return <p className="m-0 text-sm text-text-muted" data-testid="facts">{design.facts === "right" ? `${asker} says the facts are right.` : `${asker} hasn’t checked the facts yet.`}</p>;
}

function LinkForm({ label, hint, action, pending, problem, submit, cancel }: { label: string; hint: string; action: string; pending: boolean; problem?: string; submit: (link: string) => void; cancel: () => void }) {
  const [value, setValue] = useState("");
  useUnsavedGuard(value.trim() !== "" && !pending, "Discard this unsaved link?");
  return (
    <form
      noValidate
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit(value);
      }}
    >
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {label}
        <input className={`${input} ${big}`} type="url" value={value} maxLength={500} autoFocus placeholder="https://" onChange={(e) => setValue(e.target.value)} aria-invalid={problem ? true : undefined} aria-describedby="link-hint" />
      </label>
      <span id="link-hint" className="text-[13px] text-text-muted">
        {hint}
      </span>
      {problem ? (
        <span role="alert" className="text-[13px] font-semibold text-danger-text">
          {problem}
        </span>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={button()}>
          {pending ? "Saving…" : action}
        </button>
        <button type="button" disabled={pending} className={button({ variant: "ghost" })} onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** For the asker: the draft, and one small question about it. It decides nothing by itself. */
export function CheckDraft({ design }: { design: DesignView }) {
  const [wrong, setWrong] = useState(false);
  const [note, setNote] = useState(design.factsNote);
  const { save, pending, error } = useSave();
  useUnsavedGuard(wrong && note.trim() !== design.factsNote.trim() && !pending, "Discard your unsaved note?");
  const say = (right: boolean) => save(() => checkFactsAction(design.jobId, design.version, { right, note }), "Thank you");
  return (
    <section aria-labelledby="check-title" className={card} data-testid="check-draft">
      <h2 id="check-title" className="m-0 text-base">
        A draft to check
      </h2>
      <DraftLink href={design.draftLink} />
      {design.facts && !wrong ? (
        <>
          <p className="m-0 text-sm">{design.facts === "right" ? "You said the facts are right." : `You said something is wrong: ${design.factsNote}`} Communications takes it from here.</p>
          <button type="button" className={`${button({ variant: "ghost", size: "sm" })} self-start`} onClick={() => (design.facts === "right" ? setWrong(true) : say(true))} disabled={pending}>
            {design.facts === "right" ? "Something is wrong after all" : "The facts are right after all"}
          </button>
        </>
      ) : wrong ? (
        <form
          noValidate
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            say(false);
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            What is wrong?
            <textarea className={`${textarea} text-base`} rows={3} value={note} maxLength={REQUEST_NOTE_MAX} autoFocus onChange={(e) => setNote(e.target.value)} aria-invalid={error?.fields.note ? true : undefined} aria-describedby="wrong-hint" />
          </label>
          <span id="wrong-hint" className="text-[13px] text-text-muted">
            Like: It starts at 5:00, not 5:30.
          </span>
          {error?.fields.note ? (
            <span role="alert" className="text-[13px] font-semibold text-danger-text">
              {error.fields.note}
            </span>
          ) : null}
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className={button()}>
              {pending ? "Saving…" : "Tell communications"}
            </button>
            <button type="button" disabled={pending} className={button({ variant: "ghost" })} onClick={() => setWrong(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="m-0 text-sm">
            <span className="font-semibold">Are the facts right?</span> Check the date, time, place, names and spelling. Communications looks after the rest.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} className={`${button()} ${big} flex-1`} onClick={() => say(true)}>
              Yes, they’re right
            </button>
            <button type="button" className={`${button({ variant: "secondary" })} ${big} flex-1`} onClick={() => setWrong(true)}>
              Something is wrong
            </button>
          </div>
        </>
      )}
      {error && !error.fields.note ? <ErrorBox>{error.message}</ErrorBox> : null}
    </section>
  );
}

