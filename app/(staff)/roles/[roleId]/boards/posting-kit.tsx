"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "@/components/controls/link";
import { Card } from "@/components/display/card";
import { link as linkClass } from "@/components/controls/styles";
import type { PieceView, PostsView } from "@/data/hiring/role-posts-view";
import { textButton } from "../../ui";
import { CopyButton, CopyFailed, useCopy } from "./copy";
import { EditBox, PieceMenu, StaleNote, useEditor, useWriting, WritingStatus } from "./writing";

/** The role's fields as the kit copies them (E13-REQ-32). All of them are already public. */
export type KitFields = {
  title: string;
  location: string;
  employmentType: string | null;
  pay: string | null;
  applyBy: string | null;
};

/** A description ready to copy, both ways. Made on the server, so the Markdown parser stays there. */
export type Copyable = { plain: string; html: string };

type Missing = { href: string; text: string };

/** The one copy of what every board asks for. */
export function PostingKit({ roleId, listed, fields, view, shownText, original }: { roleId: string; listed: boolean; fields: KitFields; view: PostsView; shownText: Copyable; original: Copyable }) {
  const setup = `/roles/${roleId}/setup?step=2`;
  return (
    <Card title="Posting kit" data-testid="posting-kit" bodyClassName="grid gap-4 p-4 min-[900px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-[900px]:col-span-2 empty:hidden">
        <WritingStatus />
      </div>
      <div className="flex min-w-0 flex-col divide-y divide-divider">
        <Field label="Title" value={fields.title} listed={listed} testId="kit-title">
          {view.titleSuggestion ? <Suggestion title={view.titleSuggestion} listed={listed} /> : null}
        </Field>
        <Field label="Location" value={fields.location} listed={listed} testId="kit-location" />
        <Field label="Job type" value={fields.employmentType} listed={listed} testId="kit-employment" missing={{ href: setup, text: "Set job type" }} />
        <Field label="Pay" value={fields.pay} listed={listed} testId="kit-pay" missing={{ href: setup, text: "Set pay" }} />
        <Field label="Apply by" value={fields.applyBy} listed={listed} testId="kit-applyby" missing={{ href: setup, text: "Set a date" }} />
        {view.summary ? <Summary view={view.summary} listed={listed} /> : null}
      </div>
      <Description view={view.kit} shownText={shownText} original={original} listed={listed} setup={setup} />
    </Card>
  );
}

function Suggestion({ title, listed }: { title: string; listed: boolean }) {
  const { touch } = useWriting();
  const { copied, failed, shown, copy } = useCopy(title);
  return (
    <div className="flex flex-col gap-1" data-testid="kit-title-suggestion">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-[13px] text-text-muted [overflow-wrap:anywhere]">
          Clearer on a board: <span ref={shown}>{title}</span>
        </p>
        <CopyButton
          copied={copied}
          onClick={() => {
            touch();
            void copy();
          }}
          disabled={!listed}
          testId="kit-title-suggestion-copy"
          label="Suggested title"
        />
      </div>
      {failed ? <CopyFailed /> : null}
    </div>
  );
}

function Summary({ view, listed }: { view: PieceView; listed: boolean }) {
  const editor = useEditor("summary", view);
  const { touch } = useWriting();
  const { copied, failed, shown, copy } = useCopy(editor.text);
  return (
    <div className="flex flex-col gap-1 py-2 last:pb-0" data-testid="kit-summary">
      <div className="flex items-center justify-between gap-2">
        <p className="eyebrow">Short summary</p>
        <div className="flex items-center gap-2">
          <CopyButton
            copied={copied}
            onClick={() => {
              touch();
              void copy();
            }}
            disabled={!listed}
            testId="kit-summary-copy"
            label="Short summary"
          />
          <PieceMenu piece="summary" name="Short summary" view={view} editor={editor} disabled={!listed} />
        </div>
      </div>
      {editor.editing ? (
        <EditBox piece="summary" label="Short summary" editor={editor} rows={4} />
      ) : (
        <div ref={shown} className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]" data-testid="kit-summary-value">
          {view.text}
        </div>
      )}
      <StaleNote piece="summary" view={view} editor={editor} />
      {failed ? <CopyFailed /> : null}
    </div>
  );
}

function NotSet({ missing }: { missing?: Missing }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-text-muted">
      Not set.
      {missing ? (
        <Link href={missing.href} className={`${linkClass} inline-flex items-center max-[759px]:min-h-11`}>
          {missing.text}
        </Link>
      ) : null}
    </p>
  );
}

function Field({ label, value, listed, testId, missing, children }: { label: string; value: string | null; listed: boolean; testId: string; missing?: Missing; children?: ReactNode }) {
  const { touch } = useWriting();
  const { copied, failed, shown, copy } = useCopy(value ?? "");
  const id = useId();
  return (
    <div className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0" data-testid={testId}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p id={id} className="eyebrow">
            {label}
          </p>
          {value === null ? (
            <NotSet missing={missing} />
          ) : (
            <div ref={shown} role="group" aria-labelledby={id} className="text-sm [overflow-wrap:anywhere]" data-testid={`${testId}-value`}>
              {value}
            </div>
          )}
        </div>
        {value === null ? null : <CopyButton copied={copied} onClick={() => (touch(), void copy())} disabled={!listed} testId={`${testId}-copy`} label={label} />}
      </div>
      {failed ? <CopyFailed /> : null}
      {children}
    </div>
  );
}

function Description({ view, shownText, original, listed, setup }: { view: PieceView; shownText: Copyable; original: Copyable; listed: boolean; setup: string }) {
  const editor = useEditor("kit", view);
  const { touch } = useWriting();
  // The job page's own text stays one click away when something else is shown.
  const [full, setFull] = useState(false);
  const differs = view.written || view.edited;
  // While editing, Copy takes the words as typed.
  const current = editor.editing ? { plain: editor.draft, html: "" } : full ? original : shownText;
  const { plain } = current;
  // One button: formatted and plain text go on the clipboard together; each board takes what it can.
  const { copied, failed, shown, copy } = useCopy(plain, current.html || null);
  const id = useId();
  const has = plain !== "";
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="kit-description">
      <div className="flex items-center justify-between gap-2">
        <p id={id} className="eyebrow">
          Description
        </p>
        {has || editor.editing ? (
          <div className="flex items-center gap-2">
            <CopyButton
              copied={copied}
              onClick={() => {
                touch();
                void copy();
              }}
              disabled={!listed}
              testId="kit-description-copy"
              label="Description"
            />
            <PieceMenu piece="kit" name="Description" view={view} editor={editor} disabled={!listed} />
          </div>
        ) : null}
      </div>
      {editor.editing ? (
        <>
          <p className="text-[13px] text-text-muted">A line starting with ## is a heading; one starting with - is a bullet.</p>
          <EditBox piece="kit" label="Description" editor={editor} rows={16} />
        </>
      ) : has ? (
        <div
          ref={shown}
          role="group"
          aria-labelledby={id}
          tabIndex={0}
          className="max-h-60 min-h-32 flex-1 basis-32 overflow-y-auto whitespace-pre-wrap rounded-(--radius) bg-surface-subtle px-3 py-2 text-sm [overflow-wrap:anywhere]"
          data-testid="kit-description-value"
        >
          {plain}
        </div>
      ) : (
        <NotSet missing={{ href: setup, text: "Add a description" }} />
      )}
      <StaleNote piece="kit" view={view} editor={editor} />
      {differs && !editor.editing && original.plain ? (
        <button type="button" className={`${textButton} self-start max-[759px]:min-h-11`} onClick={() => setFull((v) => !v)} data-testid="kit-full-text">
          {full ? "Use the shorter board version" : "Use the full job page text"}
        </button>
      ) : null}
      {failed ? <CopyFailed /> : null}
    </div>
  );
}
