"use client";

// One step of an offboarding: its tick, who and when, and its menu.

import { MoreMenu, type MoreItem } from "@/components/controls/more-menu";
import { Avatar } from "@/components/display/avatar";
import { chipClass } from "@/components/display/chip";
import { Check } from "@/components/icons/icons";
import { ErrorBox } from "@/components/forms/form-messages";
import type { OffboardingPage, TaskView } from "@/data/access/offboarding";
import { firstNameOf } from "@/data/core/first-name";
import { isPortalStep } from "@/data/offboarding/step-kinds";
import { hadNoneAction, skipAction, tickAction } from "./actions";
import { useRunAct } from "./use-run-act";
import { chipOf, detailsOf, lineOf } from "./words";

const accentButton = "inline-flex min-h-8 items-center self-start font-semibold text-accent hover:underline max-[759px]:min-h-11";
const circle = "flex size-6 items-center justify-center rounded-full border-2";

export function StepRow({ task: t, view, viewerId, onEdit, onEmailTo, children }: { task: TaskView; view: OffboardingPage; viewerId: string; onEdit: () => void; onEmailTo: () => void; children?: React.ReactNode }) {
  const { act, pending, error } = useRunAct();
  const id = view.run.id;
  const open = view.run.endedAt === null;
  const itself = isPortalStep(t.mark);
  const first = firstNameOf(view.person.name);
  const chip = chipOf(t, view.today);
  const collects = t.part === "collect" && !itself && (t.takesBack !== null || t.possessionId !== null);
  const details = t.state === "done" ? null : detailsOf(t, view);
  const items: MoreItem[] = [];
  if (open && !itself && t.state === "open") items.push({ kind: "action", id: "edit", label: "Edit", onSelect: onEdit });
  if (open && t.state === "open") items.push({ kind: "action", id: "skip", label: "Not needed", onSelect: () => act(() => skipAction(id, t.id, true), "Marked not needed") });
  if (open && t.state === "skipped") items.push({ kind: "action", id: "unskip", label: "It is needed", onSelect: () => act(() => skipAction(id, t.id, false), "Back on the list") });

  return (
    <li className="flex items-start gap-3 px-4 py-2.5 max-[759px]:gap-2 max-[759px]:px-2.5" data-testid="offboarding-task" data-state={t.state}>
      {open && !itself && t.state !== "skipped" ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={t.state === "done"}
          className="group flex size-11 shrink-0 items-center justify-center rounded-full"
          aria-label={t.title}
          disabled={pending}
          onClick={() => act(() => tickAction(id, t.id, t.state !== "done"), t.state === "done" ? "Not done" : "Done")}
        >
          <span className={`${circle} group-disabled:animate-pulse ${t.state === "done" ? "border-sage bg-sage text-white" : "border-border-strong text-transparent group-hover:border-sage group-hover:text-sage"}`}>
            <Check size={14} />
          </span>
        </button>
      ) : (
        <span className="flex size-11 shrink-0 items-center justify-center">
          <span className={`${circle} ${t.state === "done" ? "border-sage bg-sage text-white" : "border-dashed border-border-strong"}`}>{t.state === "done" ? <Check size={14} /> : null}</span>
          <span className="sr-only">{t.state === "done" ? "Done" : t.state === "skipped" ? "Not needed" : "Not done"}</span>
        </span>
      )}
      <div className="min-w-0 flex-1 pt-2">
        <p className={`m-0 break-words font-semibold ${t.state === "skipped" ? "text-text-muted line-through" : ""}`}>{t.title}</p>
        <p className="m-0 break-words text-sm text-text-muted">{lineOf(t, view, viewerId)}</p>
        {collects && t.state === "open" ? (
          t.record?.note ? (
            <p className="m-0 break-words text-sm">{t.record.note}</p>
          ) : t.record?.has ? null : (
            <p className="m-0 flex flex-wrap items-center gap-x-3 text-sm">
              <span>Not on record. Ask {first}.</span>
              {open && t.takesBack ? (
                <button type="button" className={accentButton} aria-label={`They didn’t have one: ${t.title}`} disabled={pending} onClick={() => act(() => hadNoneAction(id, t.id), "Taken off the list")}>
                  They didn’t have one
                </button>
              ) : null}
            </p>
          )
        ) : null}
        {details ? <p className="m-0 mt-1 break-words text-sm whitespace-pre-wrap">{details}</p> : null}
        {open && (t.mark === "takeover" || (t.mark === "email" && t.state !== "done")) ? (
          <button type="button" className={`${accentButton} mt-1`} aria-label={`${view.emailToName ? "Change who" : "Choose who"} gets their email`} onClick={onEmailTo}>
            {view.emailToName ? "Change who" : "Choose who"}
          </button>
        ) : null}
        {children}
        {error ? <ErrorBox>{error}</ErrorBox> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 pt-1 max-[379px]:flex-col-reverse max-[379px]:items-end">
        {chip ? <span className={chipClass(chip.late ? "danger" : "warning")}>{chip.text}</span> : null}
        <span className="max-[759px]:hidden">
          {/* Their own steps are drawn with their initials, though someone else ticks them. */}
          {t.who === "leaver" ? <Avatar name={view.person.name} id={view.person.id} size={32} /> : <Avatar name={t.assigneeName} id={t.assigneeId} size={32} />}
        </span>
        {items.length ? <MoreMenu label={`More for “${t.title}”`} items={items} danger={[]} /> : <span className="size-9 max-[759px]:hidden" />}
      </div>
    </li>
  );
}
