"use client";

import { useState } from "react";
import { Callout } from "@/app/ui/callout";
import { Chip } from "@/app/ui/chip";
import { Copy, ExternalLink, Palette } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button, input, link as linkStyle, textarea } from "@/app/ui/styles";
import type { DesignView } from "@/src/access/communications-design";
import { BRIEF_NAMES, DESIGN_STATES, type BriefValues, type DesignState } from "@/src/communications/design";
import { monthDay } from "@/src/communications/days";
import { REQUEST_NOTE_MAX } from "@/src/communications/model";
import { announceSaved, ErrorBox } from "../../roles/ui";
import { useSave } from "../use-save";
import { checkFactsAction, moveDesignAction } from "./actions";

const card = "flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card";
const big = "min-h-11 text-base";

/** Story 22.7: the design job up close, for whoever works on it: the brief to copy, the draft, and the yes. */
export function DesignCard({ design, asker, mine }: { design: DesignView; asker: string; mine: boolean }) {
  const { save, pending, error } = useSave();
  // Kept apart from the state, so a form that is open closes when the design moves (the card starts again by version).
  const [open, setOpen] = useState<"draft" | "approve" | null>(null);
  const work = design.work!;
  const move = (to: DesignState, done: string, link = "") => save(() => moveDesignAction(design.jobId, design.version, to, link), done);
  const { state } = design;

  return (
    <section aria-labelledby="design-title" className={card} data-testid="design-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="design-title" className="m-0 flex items-center gap-2 text-base">
          <Palette size={18} />
          Design
        </h2>
        {state === "to_send" ? <Chip variant={design.late ? "warning" : "neutral"}>Send by {monthDay(design.sendBy)}</Chip> : null}
        {state === "with_design" ? <Chip variant={design.late ? "warning" : "neutral"}>{design.late ? `Draft was due ${monthDay(design.firstDraftOn)}` : `Draft due ${monthDay(design.firstDraftOn)}`}</Chip> : null}
        {state === "draft_back" ? <Chip variant="warning">{work.canApprove ? "You approve" : "Waiting for a yes"}</Chip> : null}
        {state === "approved" ? <Chip variant="success">Approved</Chip> : null}
      </div>
      <Steps state={state} you={work.canApprove} />

      {state === "to_send" ? (
        <>
          {design.tooLate ? (
            <Callout tone="warning" title="Too late for the usual dates">
              If it goes by {monthDay(design.sendBy)}, a first draft could be back {monthDay(design.firstDraftOn)} and the final {monthDay(design.finalOn)}.
            </Callout>
          ) : null}
          <BriefRows design={design} values={work.values} />
          <div className="flex flex-wrap gap-2">
            {work.designUrl ? (
              <a href={work.designUrl} target="_blank" rel="noopener" className={`${button()} ${big} flex-1`}>
                <ExternalLink size={16} />
                Open their form<span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
            <button type="button" disabled={pending} className={`${button({ variant: work.designUrl ? "secondary" : "primary" })} ${big} flex-1`} onClick={() => move("with_design", "Marked as sent")}>
              I sent it
            </button>
          </div>
          <p className="m-0 text-xs text-text-muted">Nothing is sent from here. Copy the answers into their form.</p>
        </>
      ) : null}

      {state === "with_design" ? (
        <p className="m-0 text-sm">
          {design.sentOn ? `Sent ${monthDay(design.sentOn)}. ` : ""}The final is due {monthDay(design.finalOn)}.
        </p>
      ) : null}
      {state === "to_send" || state === "with_design" ? (
        open === "draft" ? (
          <LinkForm
            label="Link to the draft"
            hint={design.askerChecks && !mine ? `${asker} will be asked if the facts are right. Without a link they can’t see it.` : "If there is one."}
            action="Add the draft"
            start=""
            pending={pending}
            problem={error?.fields.link}
            submit={(link) => move("draft_back", "Draft added", link)}
            cancel={() => setOpen(null)}
          />
        ) : (
          <button type="button" className={state === "with_design" ? `${button()} ${big}` : `${button({ variant: "ghost", size: "sm" })} self-start`} onClick={() => setOpen("draft")}>
            {state === "with_design" ? "A draft came back" : "We made it ourselves"}
          </button>
        )
      ) : null}

      {state === "draft_back" ? (
        <>
          {design.draftLink ? <DraftLink href={design.draftLink} /> : null}
          <FactsSaid design={design} asker={asker} mine={mine} />
          {!work.canApprove ? (
            <p className="m-0 text-sm text-text-muted">Someone in communications approves it.</p>
          ) : open === "approve" ? (
            <LinkForm label="Link to the finished files (optional)" hint={mine ? "Kept with the request." : `${asker} will see it on their request.`} action="Approve it" start={design.draftLink} pending={pending} problem={error?.fields.link} submit={(link) => move("approved", "Approved", link)} cancel={() => setOpen(null)} />
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={`${button()} ${big} flex-1`} onClick={() => setOpen("approve")}>
                Approve it
              </button>
              <button type="button" disabled={pending} className={`${button({ variant: "secondary" })} ${big} flex-1`} onClick={() => move("with_design", "Waiting for a new draft")}>
                It needs changes
              </button>
            </div>
          )}
          {work.canApprove && open === null ? <p className="m-0 text-xs text-text-muted">For changes, tell the design team yourself. A new draft is then asked for here.</p> : null}
        </>
      ) : null}

      {state === "approved" ? <p className="m-0 text-sm">The design is ready to use.</p> : null}

      {state !== "to_send" ? (
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-accent">What the design team was asked</summary>
          <BriefRows design={design} values={work.values} />
        </details>
      ) : null}
      {state === "with_design" ? (
        <button type="button" disabled={pending} className={`${button({ variant: "ghost", size: "sm" })} self-start`} onClick={() => move("to_send", "Saved")}>
          It wasn’t sent after all
        </button>
      ) : null}
      {state === "approved" && work.canApprove ? (
        <button type="button" disabled={pending} className={`${button({ variant: "ghost", size: "sm" })} self-start`} onClick={() => move("draft_back", "Saved")}>
          Not approved yet
        </button>
      ) : null}
      {error && !error.fields.link ? <ErrorBox>{error.message}</ErrorBox> : null}
    </section>
  );
}

function Steps({ state, you }: { state: DesignState; you: boolean }) {
  const at = DESIGN_STATES.indexOf(state);
  const names: Record<DesignState, string> = { to_send: "To send", with_design: "Sent", draft_back: you ? "You approve" : "Approval", approved: "Approved" };
  return (
    <ol className="m-0 grid list-none grid-cols-4 gap-1.5 p-0" aria-label="Where the design is">
      {DESIGN_STATES.map((s, i) => (
        <li
          key={s}
          aria-current={i === at ? "step" : undefined}
          className={`border-t-4 pt-1 text-xs font-semibold leading-tight ${i < at || state === "approved" ? "border-success-text text-success-text" : i === at ? "border-accent text-accent" : "border-divider text-text-muted"}`}
        >
          {names[s]}
        </li>
      ))}
    </ol>
  );
}

/** Each answer in the order of the design team's form, with its own copy button. */
function BriefRows({ design, values }: { design: DesignView; values: BriefValues }) {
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

function DraftLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`${button({ variant: "secondary" })} ${big}`}>
      <ExternalLink size={16} />
      See the draft<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function FactsSaid({ design, asker, mine }: { design: DesignView; asker: string; mine: boolean }) {
  if (design.facts === "right") return <p className="m-0 text-sm" data-testid="facts">{mine ? "You said" : `${asker} says`} the facts are right.</p>;
  if (design.facts === "wrong")
    return (
      <Callout tone="warning" title={mine ? "You said something is wrong" : `${asker} says something is wrong`}>
        <span className="whitespace-pre-wrap break-words" data-testid="facts">{design.factsNote}</span>
      </Callout>
    );
  if (mine || !design.askerChecks) return null;
  return <p className="m-0 text-sm text-text-muted" data-testid="facts">{design.draftLink ? `${asker} hasn’t checked the facts yet.` : `There is no link, so ${asker} can’t check the facts.`}</p>;
}

function LinkForm({ label, hint, action, start, pending, problem, submit, cancel }: { label: string; hint: string; action: string; start: string; pending: boolean; problem?: string; submit: (link: string) => void; cancel: () => void }) {
  const [value, setValue] = useState(start);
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

/** For the asker: the draft, and one small question about it. Whoever answers requests still decides. */
export function CheckDraft({ design }: { design: DesignView }) {
  const [wrong, setWrong] = useState(false);
  const [note, setNote] = useState(design.factsNote);
  const { save, pending, error } = useSave();
  const say = (right: boolean) => save(() => checkFactsAction(design.jobId, design.version, { right, note }), "Thank you");
  return (
    <section aria-labelledby="check-title" className={card} data-testid="check-draft">
      <h2 id="check-title" className="m-0 text-base">
        The draft is here
      </h2>
      <DraftLink href={design.draftLink} />
      {design.facts && !wrong ? (
        <>
          <p className="m-0 text-sm">{design.facts === "right" ? "You said the facts are right." : `You said something is wrong: ${design.factsNote}`} Communications decides next.</p>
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

