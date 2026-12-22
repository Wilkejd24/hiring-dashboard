"use client";

import { useRouter } from "next/navigation";
import Link from "@/app/ui/link";
import { useId, useRef, useState, useTransition } from "react";
import { Chip } from "@/app/ui/chip";
import { Card } from "@/app/ui/card";
import { Check, ChevronDown, ExternalLink, Plus } from "@/app/ui/icons";
import { link as linkClass } from "@/app/ui/styles";
import { formatChurchDate } from "../../../format";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton } from "../../ui";
import { JOB_BOARDS, type JobBoard } from "@/src/hiring/job-boards";
import { postStatus } from "@/src/hiring/board-post-status";
import { richResultsUrl, applyLink } from "@/src/hiring/board-links";
import { addDays } from "@/src/hiring/start-date";
import type { BoardPostRow } from "@/src/hiring/board-posts";
import { editPostAction, markOtherPostedAction, markPostedAction, takeDownPostAction, undoPostAction } from "./actions";

/** The role's fields as the kit copies them (E13-REQ-32). All of them are already public. */
export type KitFields = {
  title: string;
  location: string;
  employmentType: string | null;
  pay: string | null;
  applyBy: string | null;
  descriptionPlain: string;
  descriptionHtml: string;
};

type Problem = { message: string; fields?: Record<string, string> } | null;

const count = (n: number) => `${n} ${n === 1 ? "application" : "applications"}`;

function statusText(post: BoardPostRow | undefined, today: string): string {
  const s = postStatus(post, today);
  switch (s.kind) {
    case "not_posted":
      return "Not posted";
    case "taken_down":
      return `Taken down ${formatChurchDate(s.takenDownOn)}`;
    case "ended":
      return "Ended";
    default:
      return `Posted ${formatChurchDate(s.postedOn)}${s.endsOn ? ` · ends ${formatChurchDate(s.endsOn)}` : ""}`;
  }
}

function statusChip(post: BoardPostRow | undefined, today: string) {
  const kind = postStatus(post, today).kind;
  const variant = kind === "posted" ? "success" : kind === "ended" ? "warning" : "neutral";
  return (
    <Chip variant={variant} data-testid="board-status">
      {statusText(post, today)}
    </Chip>
  );
}

export function BoardsList({
  roleId,
  listed,
  origin,
  fields,
  posts,
  counts,
  today,
}: {
  roleId: string;
  listed: boolean;
  origin: string;
  fields: KitFields;
  posts: BoardPostRow[];
  counts: Record<string, number>;
  today: string;
}) {
  // One row per board: its live post, else its most recent taken-down one (posts arrive oldest first).
  const byKey = new Map<string, BoardPostRow>();
  for (const p of posts.filter((x) => x.boardKey !== "other")) {
    const have = byKey.get(p.boardKey);
    if (!have || !p.takenDownOn || have.takenDownOn) byKey.set(p.boardKey, p);
  }
  const others = posts.filter((p) => p.boardKey === "other");
  return (
    <div className="flex flex-col gap-3" data-testid="boards-list">
      {JOB_BOARDS.map((b) =>
        b.automatic ? (
          <AutomaticRow key={b.key} board={b} roleId={roleId} origin={origin} />
        ) : (
          <ManualRow key={b.key} board={b} roleId={roleId} listed={listed} origin={origin} fields={fields} post={byKey.get(b.key)} count={counts[b.key] ?? 0} today={today} />
        ),
      )}
      <OtherRows roleId={roleId} listed={listed} posts={others} today={today} />
    </div>
  );
}

function AutomaticRow({ board, roleId, origin }: { board: JobBoard; roleId: string; origin: string }) {
  return (
    <Card as="article" data-testid={`board-row-${board.key}`} bodyClassName="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-base">{board.name}</h3>
        <span className="text-sm text-text-muted">{board.cost}</span>
      </div>
      {board.key === "google" ? (
        <>
          <p className="text-sm">Shows in Google&apos;s job search while the role is listed.</p>
          <a href={richResultsUrl(`${origin}/jobs/${roleId}`)} target="_blank" rel="noopener noreferrer" className={`${linkClass} inline-flex items-center gap-1 text-sm`} data-testid="board-rich-results">
            Test this job in Google
            <ExternalLink size={14} />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </>
      ) : (
        <>
          <p className="text-sm">Shows on the church website through the Website kit.</p>
          <Link href="/settings/website" className={`${linkClass} text-sm`}>
            Website kit settings
          </Link>
        </>
      )}
    </Card>
  );
}

type ClipFailure = HTMLElement | null;

/** Copies text (and optionally html) to the clipboard. On failure, selects the shown text so it can be copied by hand. */
async function copyToClipboard(text: string, html: string | null, shown: ClipFailure): Promise<boolean> {
  try {
    if (html !== null && typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]);
      } catch {
        await navigator.clipboard.writeText(text);
      }
    } else {
      await navigator.clipboard.writeText(text);
    }
    return true;
  } catch {
    if (shown) {
      const range = document.createRange();
      range.selectNodeContents(shown);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    return false;
  }
}

function CopyField({ label, value, html = null, testId, preview }: { label: string; value: string | null; html?: string | null; testId: string; preview?: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const shown = useRef<HTMLDivElement>(null);
  const id = useId();
  async function copy() {
    if (value === null) return;
    const done = await copyToClipboard(value, html, shown.current);
    setFailed(!done);
    setCopied(done);
    if (done) {
      announceSaved("Copied");
      window.setTimeout(() => setCopied(false), 4000);
    }
  }
  return (
    <div className="flex flex-col gap-1 border-t border-divider pt-3 first:border-t-0 first:pt-0" data-testid={testId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={id} className="eyebrow">
          {label}
        </span>
        {value === null ? null : (
          <button type="button" onClick={() => void copy()} className={secondaryButton} data-testid={`${testId}-copy`}>
            {copied ? <Check size={16} /> : null}
            {copied ? "Copied" : "Copy"}
            <span className="sr-only"> {label}</span>
          </button>
        )}
      </div>
      {value === null ? (
        <p className="text-sm text-text-muted">Not set</p>
      ) : (
        <div ref={shown} role="group" aria-labelledby={id} className="max-h-40 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded-(--radius) bg-surface-subtle px-3 py-2 text-sm" data-testid={`${testId}-value`}>
          {preview ?? value}
        </div>
      )}
      {failed ? <p role="status" className="text-[13px] text-text-muted">Copying didn&apos;t work here. The text is selected: copy it by hand.</p> : null}
    </div>
  );
}

function ManualRow({
  board,
  roleId,
  listed,
  origin,
  fields,
  post,
  count: applications,
  today,
}: {
  board: JobBoard;
  roleId: string;
  listed: boolean;
  origin: string;
  fields: KitFields;
  post: BoardPostRow | undefined;
  count: number;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const kind = postStatus(post, today).kind;
  const copyOff = !listed;
  return (
    <Card as="article" data-testid={`board-row-${board.key}`} bodyClassName="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-base">{board.name}</h3>
          <p className="text-sm text-text-muted">{board.cost}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {statusChip(post, today)}
          <span className="text-sm tabular-nums text-text-muted" data-testid="board-count">
            {count(applications)}
          </span>
        </div>
      </div>
      <PostActions roleId={roleId} board={board} post={post} kind={kind} listed={listed} today={today} />
      <button
        type="button"
        className={`${textButton} inline-flex items-center gap-1 self-start px-0`}
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen((v) => !v)}
        data-testid={`board-toggle-${board.key}`}
      >
        <ChevronDown size={16} className={open ? "rotate-180" : ""} />
        {open ? "Hide" : "Show"} the post kit for {board.name}
      </button>
      {open ? (
        <div id={panel} className="flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface-subtle p-4 max-[759px]:p-3" data-testid={`board-kit-${board.key}`}>
          {copyOff ? <p className="text-sm text-text-muted">Open the role and take applications online to post it. Copying is off until then.</p> : null}
          {board.postUrl ? (
            <a href={board.postUrl} target="_blank" rel="noopener noreferrer" className={`${primaryButton} self-start`} data-testid={`board-open-${board.key}`}>
              Open {board.name}&apos;s post page
              <ExternalLink size={16} />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
          {board.tips.length > 0 ? (
            <ul className="list-disc pl-5 text-sm">
              {board.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : null}
          <fieldset disabled={copyOff} className="flex min-w-0 flex-col gap-3">
            <legend className="sr-only">Fields to copy</legend>
            <CopyField label="Title" value={fields.title} testId={`${board.key}-title`} />
            <CopyField label="Location" value={fields.location} testId={`${board.key}-location`} />
            <CopyField label="Employment type" value={fields.employmentType} testId={`${board.key}-employment`} />
            <CopyField label="Pay" value={fields.pay} testId={`${board.key}-pay`} />
            <CopyField label="Apply by" value={fields.applyBy} testId={`${board.key}-applyby`} />
            <CopyField label="Description as plain text" value={fields.descriptionPlain || null} testId={`${board.key}-description-plain`} />
            <CopyField label="Description as formatted text" value={fields.descriptionPlain || null} html={fields.descriptionHtml || null} preview={fields.descriptionPlain} testId={`${board.key}-description-html`} />
            <CopyField label="Apply link" value={applyLink(origin, roleId, board.key)} testId={`${board.key}-apply-link`} />
          </fieldset>
        </div>
      ) : null}
    </Card>
  );
}

function PostActions({ roleId, board, post, kind, listed, today }: { roleId: string; board: JobBoard; post: BoardPostRow | undefined; kind: string; listed: boolean; today: string }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"mark" | "edit" | null>(null);
  const [problem, setProblem] = useState<Problem>(null);
  const [pending, start] = useTransition();

  function act(run: () => Promise<{ ok: boolean; error?: { message: string } }>, done: string) {
    setProblem(null);
    start(async () => {
      const result = await run();
      if (!result.ok) {
        setProblem({ message: result.error?.message ?? "Couldn't save." });
        return;
      }
      announceSaved(done);
      router.refresh();
    });
  }
  const liveish = kind === "posted" || kind === "ended";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {!post || kind === "taken_down" ? (
          <button type="button" className={secondaryButton} disabled={!listed} onClick={() => setDialog("mark")} data-testid={`board-mark-${board.key}`}>
            Mark as posted
          </button>
        ) : null}
        {liveish ? (
          <>
            <button type="button" className={secondaryButton} onClick={() => setDialog("edit")} data-testid={`board-edit-${board.key}`}>
              Edit
            </button>
            <button type="button" className={secondaryButton} disabled={pending} onClick={() => act(() => takeDownPostAction(post!.id), "Marked taken down")} data-testid={`board-takedown-${board.key}`}>
              Mark taken down
            </button>
          </>
        ) : null}
        {post ? (
          <button type="button" className={textButton} disabled={pending} onClick={() => act(() => undoPostAction(post.id, post.takenDownOn ? "taken_down" : "posted"), "Undone")} data-testid={`board-undo-${board.key}`}>
            Undo
          </button>
        ) : null}
      </div>
      {problem ? <ErrorBox>{problem.message}</ErrorBox> : null}
      <DatesDialog
        key={`${dialog}-${post?.id}-${post?.postedOn}-${post?.endsOn}`}
        open={dialog !== null}
        title={dialog === "edit" ? `Edit ${board.name} post` : `Mark ${board.name} as posted`}
        initial={dialog === "edit" && post ? { postedOn: post.postedOn, endsOn: post.endsOn ?? "" } : { postedOn: today, endsOn: board.postDays ? addDays(today, board.postDays) : "" }}
        onClose={() => setDialog(null)}
        onSave={(v) => (dialog === "edit" && post ? editPostAction(post.id, v) : markPostedAction(roleId, { boardKey: board.key, ...v }))}
        saved={dialog === "edit" ? "Post changed" : "Marked as posted"}
        testId={`board-dialog-${board.key}`}
        postDays={dialog === "edit" ? null : board.postDays}
      />
    </div>
  );
}

type SaveResult = Promise<{ ok: boolean; error?: { message: string; fields?: Record<string, string> } }>;

/** The posted and end date form shared by Mark as posted and Edit (E13-REQ-34). `extra` adds the Other board's name and address. */
function DatesDialog({
  open,
  title,
  initial,
  onClose,
  onSave,
  saved,
  testId,
  other = false,
  postDays = null,
}: {
  open: boolean;
  title: string;
  initial: { postedOn: string; endsOn: string };
  onClose: () => void;
  onSave: (v: { postedOn: string; endsOn: string; boardName: string; boardUrl: string }) => SaveResult;
  saved: string;
  testId: string;
  other?: boolean;
  /** The board's usual days: while "Ends on" is untouched it follows "Posted on" (E13-REQ-34). */
  postDays?: number | null;
}) {
  const [endsTouched, setEndsTouched] = useState(false);
  const router = useRouter();
  const [postedOn, setPostedOn] = useState(initial.postedOn);
  const [endsOn, setEndsOn] = useState(initial.endsOn);
  const [boardName, setBoardName] = useState("");
  const [boardUrl, setBoardUrl] = useState("");
  const [problem, setProblem] = useState<Problem>(null);
  const [pending, start] = useTransition();
  const ids = useId();
  const fieldError = (k: string) => problem?.fields?.[k];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setProblem(null);
    start(async () => {
      const result = await onSave({ postedOn, endsOn, boardName, boardUrl });
      if (!result.ok) {
        setProblem({ message: result.error?.message ?? "Couldn't save.", fields: result.error?.fields });
        return;
      }
      announceSaved(saved);
      onClose();
      router.refresh();
    });
  }
  return (
    <Dialog open={open} onClose={onClose} title={title} testId={testId}>
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        {other ? (
          <>
            <div>
              <label htmlFor={`${ids}-name`} className="mb-1 block text-sm font-semibold">
                Board name
              </label>
              <input id={`${ids}-name`} className={inputClass} value={boardName} onChange={(e) => setBoardName(e.target.value)} maxLength={80} aria-invalid={Boolean(fieldError("boardName"))} aria-describedby={`${ids}-name-err`} data-testid="other-name" />
              <FieldError id={`${ids}-name-err`} message={fieldError("boardName")} />
            </div>
            <div>
              <label htmlFor={`${ids}-url`} className="mb-1 block text-sm font-semibold">
                Web address (optional)
              </label>
              <input id={`${ids}-url`} className={inputClass} value={boardUrl} onChange={(e) => setBoardUrl(e.target.value)} maxLength={500} inputMode="url" aria-invalid={Boolean(fieldError("boardUrl"))} aria-describedby={`${ids}-url-err`} data-testid="other-url" />
              <FieldError id={`${ids}-url-err`} message={fieldError("boardUrl")} />
            </div>
          </>
        ) : null}
        <div>
          <label htmlFor={`${ids}-posted`} className="mb-1 block text-sm font-semibold">
            Posted on
          </label>
          <input id={`${ids}-posted`} type="date" className={inputClass} value={postedOn} onChange={(e) => {
              setPostedOn(e.target.value);
              if (!endsTouched && postDays && /^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) setEndsOn(addDays(e.target.value, postDays));
            }} aria-invalid={Boolean(fieldError("postedOn"))} aria-describedby={`${ids}-posted-err`} data-testid="post-posted-on" />
          <FieldError id={`${ids}-posted-err`} message={fieldError("postedOn")} />
        </div>
        <div>
          <label htmlFor={`${ids}-ends`} className="mb-1 block text-sm font-semibold">
            Ends on (optional)
          </label>
          <input id={`${ids}-ends`} type="date" className={inputClass} value={endsOn} onChange={(e) => {
              setEndsTouched(true);
              setEndsOn(e.target.value);
            }} aria-invalid={Boolean(fieldError("endsOn"))} aria-describedby={`${ids}-ends-err`} data-testid="post-ends-on" />
          <FieldError id={`${ids}-ends-err`} message={fieldError("endsOn")} />
        </div>
        {problem && !problem.fields ? <ErrorBox>{problem.message}</ErrorBox> : null}
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" className={secondaryButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={pending} data-testid="post-save">
            Save
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function OtherRows({ roleId, listed, posts, today }: { roleId: string; listed: boolean; posts: BoardPostRow[]; today: string }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<BoardPostRow | null>(null);
  const [problem, setProblem] = useState<Problem>(null);
  const [pending, start] = useTransition();
  function act(run: () => Promise<{ ok: boolean; error?: { message: string } }>, done: string) {
    setProblem(null);
    start(async () => {
      const result = await run();
      if (!result.ok) {
        setProblem({ message: result.error?.message ?? "Couldn't save." });
        return;
      }
      announceSaved(done);
      router.refresh();
    });
  }
  return (
    <Card as="article" title="Other board" data-testid="board-row-other" bodyClassName="flex flex-col gap-3 p-4">
      <p className="text-sm text-text-muted">Posted somewhere not listed above? Note it here so we can remind you to take it down.</p>
      {posts.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {posts.map((p) => {
            const kind = postStatus(p, today).kind;
            const liveish = kind === "posted" || kind === "ended";
            return (
              <li key={p.id} className="flex flex-col gap-2 border-t border-divider pt-3 first:border-t-0 first:pt-0" data-testid="other-post">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {p.boardUrl ? (
                    <a href={p.boardUrl} target="_blank" rel="noopener noreferrer" className={`${linkClass} text-sm`}>
                      {p.boardName}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  ) : (
                    <span className="text-sm font-semibold">{p.boardName}</span>
                  )}
                  {statusChip(p, today)}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {liveish ? (
                    <>
                      <button type="button" className={secondaryButton} onClick={() => setEditing(p)} data-testid="other-edit">
                        Edit
                      </button>
                      <button type="button" className={secondaryButton} disabled={pending} onClick={() => act(() => takeDownPostAction(p.id), "Marked taken down")} data-testid="other-takedown">
                        Mark taken down
                      </button>
                    </>
                  ) : null}
                  <button type="button" className={textButton} disabled={pending} onClick={() => act(() => undoPostAction(p.id, p.takenDownOn ? "taken_down" : "posted"), "Undone")} data-testid="other-undo">
                    Undo
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {problem ? <ErrorBox>{problem.message}</ErrorBox> : null}
      <button type="button" className={`${secondaryButton} self-start`} disabled={!listed} onClick={() => setAdding(true)} data-testid="other-add">
        <Plus size={16} />
        Add another board
      </button>
      <DatesDialog
        key={`add-${adding}`}
        open={adding}
        other
        title="Mark another board as posted"
        initial={{ postedOn: today, endsOn: "" }}
        onClose={() => setAdding(false)}
        onSave={(v) => markOtherPostedAction(roleId, v)}
        saved="Marked as posted"
        testId="other-dialog"
      />
      <DatesDialog
        key={`edit-${editing?.id ?? "none"}`}
        open={editing !== null}
        title={`Edit ${editing?.boardName ?? "post"}`}
        initial={editing ? { postedOn: editing.postedOn, endsOn: editing.endsOn ?? "" } : { postedOn: today, endsOn: "" }}
        onClose={() => setEditing(null)}
        onSave={(v) => editPostAction(editing!.id, v)}
        saved="Post changed"
        testId="other-edit-dialog"
      />
    </Card>
  );
}


