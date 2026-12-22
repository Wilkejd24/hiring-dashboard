"use client";

import { useId, useState } from "react";
import { Card } from "@/app/ui/card";
import { SHORT_POSTS, shortPost, type ShortPostFields } from "@/src/hiring/short-posts";
import { textButton } from "../../ui";
import { CopyButton, CopyFailed, useCopy } from "./copy";

export function ShortPosts({ roleId, listed, origin, fields, counts }: { roleId: string; listed: boolean; origin: string; fields: ShortPostFields; counts: Record<string, number> }) {
  return (
    <Card title="Short posts" data-testid="short-posts" bodyClassName="p-0">
      <ul>
        {SHORT_POSTS.map((p) => (
          <ShortPost key={p.key} id={p.key} name={p.name} hint={p.hint} text={shortPost(p.key, fields, origin, roleId)} listed={listed} count={counts[p.key] ?? 0} />
        ))}
      </ul>
    </Card>
  );
}

function ShortPost({ id, name, hint, text, listed, count }: { id: string; name: string; hint: string; text: string; listed: boolean; count: number }) {
  const { copied, failed, shown, copy } = useCopy(text);
  const [open, setOpen] = useState(false);
  const panel = useId();
  const expanded = open || failed;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-divider px-4 py-3 first:border-t-0" data-testid={`short-${id}`}>
      <div className="min-w-0 flex-[1_1_14rem]">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <b className="text-sm" role="heading" aria-level={4}>
            {name}
          </b>
          <span className="text-[13px] tabular-nums text-text-muted" data-testid={`short-${id}-count`}>
            {count} {count === 1 ? "application" : "applications"}
          </span>
        </p>
        <p className="text-[13px] text-text-muted">{hint}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={`${textButton} max-[759px]:min-h-11`} aria-expanded={expanded} aria-controls={panel} onClick={() => setOpen((v) => !v)} data-testid={`short-${id}-preview`}>
          {expanded ? "Hide text" : "Show text"}
          <span className="sr-only"> of the {name} post</span>
        </button>
        <CopyButton copied={copied} onClick={() => void copy()} disabled={!listed} testId={`short-${id}-copy`} label={`${name} post`} />
      </div>
      <div id={panel} hidden={!expanded} className="w-full">
        <div ref={shown} className="whitespace-pre-wrap rounded-(--radius) bg-surface-subtle px-3 py-2 text-sm [overflow-wrap:anywhere]" data-testid={`short-${id}-value`}>
          {text}
        </div>
        {failed ? <CopyFailed /> : null}
      </div>
    </li>
  );
}
