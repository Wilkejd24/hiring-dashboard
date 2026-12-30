"use client";

// One onboarding task in the checklist: its tick box, who does it, when it is due and its menu.

import { Avatar } from "@/components/display/avatar";
import { chipClass } from "@/components/display/chip";
import { Check } from "@/components/icons/icons";
import type { NewHire } from "@/data/access/onboarding-staff";
import type { TaskView } from "@/data/hiring/onboarding-view";
import { HIRE_TASK_KIND_LABELS } from "@/data/hiring/onboarding-labels";
import { dayWords, dueChip } from "@/data/hiring/onboarding-model";
import { formatDay } from "@/components/formatting/format";
import { MoreMenu } from "@/components/controls/more-menu";
import { hasNothingToRead } from "./welcome-editor";
import { firstNameOf } from "@/data/core/first-name";

const SIGNED: Record<NonNullable<TaskView["hireTaskKind"]>, string> = {
  tick: "ticked it",
  details: "filled it in",
  acknowledge: "signed off",
  upload: "uploaded it",
};

function doneLine(t: TaskView, first: string): string {
  const day = t.doneAt ? ` ${formatDay(t.doneAt)}` : "";
  if (!t.doneByName && t.gives === "portal") return `Ticked itself${day ? ` ·${day}` : ""}`;
  if (!t.doneByName) return `${first} ${t.hireTaskKind ? SIGNED[t.hireTaskKind] : "did it"}${day}`;
  return `Marked done by ${t.doneByName}${day ? ` ·${day}` : ""}${t.doneNote ? ` · ${t.doneNote}` : ""}`;
}

const circle = "flex size-6 items-center justify-center rounded-full border-2";

export function TaskRow({
  task: t,
  today,
  hire,
  canTick,
  canManage,
  busy,
  onTick,
  onUntick,
  onEdit,
  onSkip,
}: {
  task: TaskView;
  today: string;
  hire: NewHire;
  canTick: boolean;
  canManage: boolean;
  busy: boolean;
  onTick: () => void;
  /** Story 26.10: only for a done step that gave something. */
  onUntick?: () => void;
  onEdit: () => void;
  onSkip: () => void;
}) {
  const first = firstNameOf(hire.name);
  const who = t.assigneeKind === "new_hire" ? first : t.assigneeKind === "user" ? firstNameOf(t.assigneeName) : t.assigneeName;
  const avatar =
    t.assigneeKind === "new_hire"
      ? { name: hire.name, id: hire.personId }
      : { name: t.assigneeName, id: t.assigneeUserId ?? "hiring-manager" };
  const chip = dueChip(t, today);
  const line =
    t.state === "done"
      ? doneLine(t, first)
      : t.state === "skipped"
        ? `Skipped${t.skippedByName ? ` by ${t.skippedByName}` : ""}: ${t.skipReason}`
        : `Due ${dayWords(t.dueDate, today)} · ${who}${t.hireTaskKind ? ` · ${HIRE_TASK_KIND_LABELS[t.hireTaskKind]}` : ""}`;
  return (
    <li className="flex items-center gap-3 px-4 py-2.5 max-[759px]:items-start max-[759px]:gap-2 max-[759px]:px-2.5" data-testid="onboarding-task" data-state={t.state}>
      {canTick ? (
        <button
          type="button"
          className="group flex size-11 shrink-0 items-center justify-center rounded-full"
          aria-label={t.assigneeKind === "new_hire" ? `Mark “${t.title}” done for ${first}` : `Mark “${t.title}” done`}
          disabled={busy}
          onClick={onTick}
          data-testid="onboarding-done"
        >
          <span className={`${circle} border-border-strong text-transparent group-hover:border-sage group-hover:text-sage group-disabled:animate-pulse`}>
            <Check size={14} />
          </span>
        </button>
      ) : onUntick ? (
        <button type="button" className="flex size-11 shrink-0 items-center justify-center rounded-full" aria-label={`Untick “${t.title}”`} disabled={busy} onClick={onUntick} data-testid="onboarding-untick">
          <span className={`${circle} border-sage bg-sage text-white`}>
            <Check size={14} />
          </span>
        </button>
      ) : (
        <span className="flex size-11 shrink-0 items-center justify-center">
          <span className={`${circle} ${t.state === "done" ? "border-sage bg-sage text-white" : t.state === "skipped" ? "border-dashed border-border-strong" : "border-border-strong"}`}>
            {t.state === "done" ? <Check size={14} /> : null}
          </span>
          <span className="sr-only">{t.state === "done" ? "Done" : t.state === "skipped" ? "Skipped" : "Not done"}</span>
        </span>
      )}
      <div className="min-w-0 flex-1 max-[759px]:pt-2">
        <p className={`m-0 break-words font-semibold ${t.state === "skipped" ? "text-text-muted line-through" : ""}`}>{t.title}</p>
        <p className="m-0 break-words text-sm text-text-muted">{line}</p>
        {hasNothingToRead(t) ? (
          <p className="m-0 mt-1">
            <span className={chipClass("warning")} data-testid="onboarding-needs-file">
              Needs a file
            </span>
          </p>
        ) : null}
        {t.details ? <p className="m-0 mt-1 break-words text-sm whitespace-pre-wrap">{t.details}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 max-[759px]:pt-1 max-[379px]:flex-col-reverse max-[379px]:items-end">
        {chip ? (
          <span className={chipClass(chip.late ? "danger" : "warning")} data-testid={chip.late ? "onboarding-overdue" : "onboarding-due"}>
            {chip.text}
          </span>
        ) : null}
        <span className="max-[759px]:hidden">
          <Avatar name={avatar.name} id={avatar.id} size={32} />
        </span>
        {canManage && t.state === "open" ? (
          <MoreMenu
            label={`More for “${t.title}”`}
            items={[
              { kind: "action", id: "edit", label: "Edit", onSelect: onEdit, testId: "onboarding-edit" },
              { kind: "action", id: "skip", label: "Skip…", onSelect: onSkip, testId: "onboarding-skip" },
            ]}
            danger={[]}
          />
        ) : (
          // Keeps the avatars in one column.
          canManage ? <span className="size-9 max-[759px]:hidden" /> : null
        )}
      </div>
    </li>
  );
}
