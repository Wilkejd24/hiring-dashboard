"use client";

import dynamic from "next/dynamic";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Bold, Heading, Link as LinkIcon, List, ListOrdered } from "@/components/icons/icons";
import { PUBLIC_DESCRIPTION_MAX_LENGTH } from "@/data/hiring/model";

type ToolId = "heading" | "bold" | "bullets" | "numbers" | "link";
const TOOLS: { id: ToolId; label: string; title: string; Icon: typeof Bold }[] = [
  { id: "heading", label: "Heading", title: "Heading", Icon: Heading },
  { id: "bold", label: "Bold", title: "Bold (Ctrl+B)", Icon: Bold },
  { id: "bullets", label: "Bulleted list", title: "Bulleted list", Icon: List },
  { id: "numbers", label: "Numbered list", title: "Numbered list", Icon: ListOrdered },
  { id: "link", label: "Link", title: "Link", Icon: LinkIcon },
];

const LINE_LIMIT_NEAR = 200;

// The Markdown renderer is needed only for the Preview tab: fetched when the tabs are pointed at or focused.
const loadMarkdown = () => import("@/components/display/markdown");
const JobMarkdown = dynamic(() => loadMarkdown().then((m) => m.JobMarkdown), { ssr: false });

/** Replaces `start..end` with `text` as one undoable edit that also fires `input`, then selects `selStart..selEnd`. */
function edit(ta: HTMLTextAreaElement, start: number, end: number, text: string, selStart: number, selEnd: number) {
  ta.focus();
  // A change that would pass the limit is refused, so nothing is truncated or garbled.
  if (ta.value.length - (end - start) + text.length > PUBLIC_DESCRIPTION_MAX_LENGTH) return;
  ta.setSelectionRange(start, end);
  let done = false;
  try {
    done = document.execCommand("insertText", false, text);
  } catch {
    done = false;
  }
  if (!done || ta.value.slice(start, start + text.length) !== text) {
    ta.setRangeText(text, start, end, "end");
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
  ta.setSelectionRange(selStart, selEnd);
}

function lineStart(value: string, index: number) {
  return value.lastIndexOf("\n", index - 1) + 1;
}

function applyTool(ta: HTMLTextAreaElement, tool: ToolId) {
  const { value, selectionStart: s, selectionEnd: e } = ta;
  if (tool === "bold") {
    if (s === e) {
      edit(ta, s, e, "**bold text**", s + 2, s + 11);
    } else {
      const picked = value.slice(s, e);
      edit(ta, s, e, `**${picked}**`, s + 2, s + 2 + picked.length);
    }
    return;
  }
  if (tool === "link") {
    const picked = value.slice(s, e) || "link text";
    const text = `[${picked}](https://)`;
    const urlStart = s + picked.length + 3;
    edit(ta, s, e, text, s === e ? s + 1 : urlStart, s === e ? s + 1 + picked.length : urlStart + "https://".length);
    if (s !== e) ta.setSelectionRange(urlStart, urlStart + "https://".length);
    return;
  }
  const from = lineStart(value, s);
  if (tool === "heading") {
    const existing = /^#{1,6} /.exec(value.slice(from, from + 7))?.[0] ?? "";
    if (existing === "## ") edit(ta, from, from + 3, "", Math.max(from, s - 3), Math.max(from, e - 3));
    else edit(ta, from, from + existing.length, "## ", Math.max(from, s - existing.length) + 3, Math.max(from, e - existing.length) + 3);
    return;
  }
  // Lists: prefix every selected line. A selection that ends right after a line break leaves that last empty line alone.
  const stop = e > s && value[e - 1] === "\n" ? e - 1 : e;
  let to = value.indexOf("\n", stop);
  if (to === -1) to = value.length;
  const lines = value.slice(from, to).split("\n");
  const marker = (i: number) => (tool === "bullets" ? "- " : `${i + 1}. `);
  const anyMarker = /^(?:[-*+]|\d{1,9}[.)]) /;
  const allMarked = lines.every((line, i) => line.startsWith(marker(i)));
  const next = lines
    .map((line, i) => (allMarked ? line.slice(marker(i).length) : marker(i) + line.replace(anyMarker, "")))
    .join("\n");
  edit(ta, from, to, next, from, from + next.length);
}

/**
 * E12-REQ-03: the public description editor. A labelled textarea (kept as the
 * form field `publicDescription`) with Write/Preview tabs, a formatting toolbar,
 * a character count and a formatting help disclosure. The textarea stays in the
 * DOM on the Preview tab so the form still posts and dirty-checks its value.
 */
export function DescriptionEditor({
  defaultValue,
  invalid,
  describedBy,
}: {
  defaultValue: string;
  invalid: boolean;
  describedBy: string;
}) {
  const uid = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [tool, setTool] = useState(0);
  const toolRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  function grow() {
    const ta = ref.current;
    if (!ta) return;
    const line = parseFloat(getComputedStyle(ta).lineHeight) || 22;
    const pad = ta.offsetHeight - ta.clientHeight;
    const top = ta.scrollTop;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight + pad, line * 24 + 24)}px`;
    ta.scrollTop = top;
  }
  useEffect(grow, [value, tab]);

  function onToolbarKey(e: KeyboardEvent<HTMLDivElement>) {
    const keys: Record<string, number> = {
      ArrowRight: (tool + 1) % TOOLS.length,
      ArrowLeft: (tool - 1 + TOOLS.length) % TOOLS.length,
      Home: 0,
      End: TOOLS.length - 1,
    };
    if (!(e.key in keys)) return;
    e.preventDefault();
    setTool(keys[e.key]);
    toolRefs.current[keys[e.key]]?.focus();
  }

  function onTabKey(e: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === "ArrowRight" || e.key === "End" ? "preview" : "write";
    setTab(next);
    tabRefs.current[next]?.focus();
  }

  function onTextareaKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") {
      e.preventDefault();
      applyTool(e.currentTarget, "bold");
    }
  }

  const length = value.length;
  const near = length >= PUBLIC_DESCRIPTION_MAX_LENGTH - LINE_LIMIT_NEAR;
  const tabClass = (on: boolean) =>
    `-mb-px min-h-9 border-0 border-b-2 bg-transparent px-3 text-[13px] font-semibold max-[759px]:min-h-11 ${on ? "border-brand text-text" : "border-transparent text-text-muted hover:text-text"}`;

  return (
    <div className="overflow-hidden rounded-(--radius) border border-border bg-surface" data-testid="description-editor">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider bg-surface-subtle pl-1 pr-1.5">
        <div role="tablist" aria-label="Description" className="flex" onKeyDown={onTabKey} onPointerEnter={loadMarkdown} onFocus={loadMarkdown}>
          {(["write", "preview"] as const).map((id) => (
            <button
              key={id}
              ref={(node) => {
                tabRefs.current[id] = node;
              }}
              type="button"
              role="tab"
              id={`${uid}-tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`${uid}-panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => setTab(id)}
              className={tabClass(tab === id)}
            >
              {id === "write" ? "Write" : "Preview"}
            </button>
          ))}
        </div>
        {tab === "write" ? (
          <div role="toolbar" aria-label="Formatting" aria-orientation="horizontal" className="flex gap-0.5" onKeyDown={onToolbarKey}>
            {TOOLS.map((t, i) => (
              <button
                key={t.id}
                ref={(node) => {
                  toolRefs.current[i] = node;
                }}
                type="button"
                aria-label={t.label}
                title={t.title}
                tabIndex={tool === i ? 0 : -1}
                onFocus={() => setTool(i)}
                onClick={() => ref.current && applyTool(ref.current, t.id)}
                className="inline-grid size-8 place-items-center rounded-md border-0 bg-transparent text-text hover:bg-surface-sunken max-[759px]:size-11"
              >
                <t.Icon size={16} />
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div
        id={`${uid}-panel-write`}
        role={tab === "write" ? "tabpanel" : undefined}
        aria-labelledby={`${uid}-tab-write`}
        hidden={tab !== "write"}
      >
        <textarea
          ref={ref}
          id="role-public-description"
          name="publicDescription"
          rows={12}
          maxLength={PUBLIC_DESCRIPTION_MAX_LENGTH}
          defaultValue={defaultValue}
          onInput={(e) => setValue(e.currentTarget.value)}
          onKeyDown={onTextareaKey}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          className="block min-h-[calc(12*1.6em+24px)] w-full resize-none border-0 bg-surface p-3 text-sm leading-[1.6] text-text max-[759px]:text-base"
        />
      </div>

      {tab === "preview" ? (
        <div id={`${uid}-panel-preview`} role="tabpanel" aria-label="Preview of public description" tabIndex={0} className="min-h-[260px] px-4 pb-2 pt-1" data-testid="description-preview">
          {value.trim() ? <JobMarkdown source={value} /> : <p className="mt-3 text-sm text-text-muted">Nothing to preview yet.</p>}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider px-3 py-2 text-[13px] text-text-muted">
        <span>
          Markdown: <b className="text-text">**bold**</b>, ## heading, - list, [link](https://…)
        </span>
        <span className="tabular-nums" aria-live={near ? "polite" : "off"} data-testid="description-count">
          {length.toLocaleString("en-US")} / {PUBLIC_DESCRIPTION_MAX_LENGTH.toLocaleString("en-US")}
        </span>
      </div>
    </div>
  );
}

/** The "Formatting help" disclosure under the editor. */
export function FormattingHelp() {
  return (
    <details className="mt-2 text-[13px] text-text-muted" data-testid="formatting-help">
      <summary className="inline-flex min-h-9 cursor-pointer items-center font-semibold text-text max-[759px]:min-h-11">Formatting help</summary>
      <ul className="m-0 mt-1 list-none space-y-1 p-0">
        <li>
          <code className="rounded bg-surface-sunken px-1 text-text">**bold**</code> for <strong className="text-text">bold</strong>, <code className="rounded bg-surface-sunken px-1 text-text">*emphasis*</code> for emphasis
        </li>
        <li>
          <code className="rounded bg-surface-sunken px-1 text-text">## Heading</code> on its own line
        </li>
        <li>
          <code className="rounded bg-surface-sunken px-1 text-text">- item</code> for a bulleted list, <code className="rounded bg-surface-sunken px-1 text-text">1. item</code> for a numbered list
        </li>
        <li>
          <code className="rounded bg-surface-sunken px-1 text-text">[words](https://example.org)</code> for a link; web addresses and email links work too
        </li>
        <li>A single line break stays a line break. Pictures, tables and HTML are not shown.</li>
      </ul>
    </details>
  );
}
