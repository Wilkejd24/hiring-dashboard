"use client";

import { useId, useState } from "react";
import { Card } from "@/components/display/card";
import { SHORT_POSTS } from "@/data/hiring/short-posts";
import type { PostPiece } from "@/data/hiring/role-posts-model";
import type { PieceView, PostsView } from "@/data/hiring/role-posts-view";
import { textButton } from "@/components/controls/styles";
import { CopyButton, CopyFailed, useCopy } from "./copy";
import { EditBox, PieceMenu, StaleNote, useEditor, useWriting, WriteOther } from "./writing";

export function ShortPosts({ listed, view, counts }: { listed: boolean; view: PostsView; counts: Record<string, number> }) {
  const { available } = useWriting();
  return (
    <Card title="Short posts" data-testid="short-posts" bodyClassName="p-0">
      <ul>
        {SHORT_POSTS.map((p) => (
          <ShortPost key={p.key} piece={p.key} name={p.name} hint={p.hint} view={view[p.key]} listed={listed} count={p.key === "instagram" ? null : (counts[p.key] ?? 0)} />
        ))}
        {view.extra ? <ShortPost piece="extra" name="Something else" hint={view.extra.request} view={view.extra} listed={listed} count={null} /> : null}
      </ul>
      {available && listed ? <WriteOther /> : null}
    </Card>
  );
}

function ShortPost({ piece, name, hint, view, listed, count }: { piece: PostPiece; name: string; hint: string; view: PieceView; listed: boolean; count: number | null }) {
  const editor = useEditor(piece, view);
  const { touch } = useWriting();
  const { copied, failed, shown, copy } = useCopy(editor.text);
  const [open, setOpen] = useState(false);
  const panel = useId();
  const expanded = open || failed || editor.editing;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-divider px-4 py-3 first:border-t-0" data-testid={`short-${piece}`}>
      <div className="min-w-0 flex-[1_1_14rem]">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <b className="text-sm" role="heading" aria-level={4}>
            {name}
          </b>
          {count === null ? null : (
            <span className="text-[13px] tabular-nums text-text-muted" data-testid={`short-${piece}-count`}>
              {count} {count === 1 ? "application" : "applications"}
            </span>
          )}
        </p>
        <p className="text-[13px] text-text-muted [overflow-wrap:anywhere]">{hint}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={`${textButton} max-[759px]:min-h-11`} aria-expanded={expanded} aria-controls={panel} onClick={() => setOpen((v) => !v)} data-testid={`short-${piece}-preview`}>
          {expanded ? "Hide text" : "Show text"}
          <span className="sr-only"> of the {name} post</span>
        </button>
        <CopyButton
          copied={copied}
          onClick={() => {
            touch();
            void copy();
          }}
          disabled={!listed}
          testId={`short-${piece}-copy`}
          label={`${name} post`}
        />
        <PieceMenu piece={piece} name={`${name} post`} view={view} editor={editor} disabled={!listed} />
      </div>
      <StaleNote piece={piece} view={view} editor={editor} />
      <div id={panel} hidden={!expanded} className="w-full">
        {editor.editing ? (
          <EditBox piece={piece} label={`${name} post`} editor={editor} />
        ) : (
          <div ref={shown} className="whitespace-pre-wrap rounded-(--radius) bg-surface-subtle px-3 py-2 text-sm [overflow-wrap:anywhere]" data-testid={`short-${piece}-value`}>
            {view.text}
          </div>
        )}
        {failed ? <CopyFailed /> : null}
      </div>
    </li>
  );
}
