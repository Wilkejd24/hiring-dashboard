import Link from "@/components/controls/link";
import { GIVES_LABELS } from "@/data/hiring/onboarding-gives";
import { FIT_LABELS } from "@/data/hiring/onboarding-fits";
import { Chip } from "@/components/display/chip";
import { notFound } from "next/navigation";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getOnboardingTemplate, listAssignableUsers, type AssignableUser, type TemplateDetail } from "@/data/access/onboarding-templates";
import { formatFileSize } from "@/data/core/document-types";
import { ASSIGNEE_LABELS, dueDayLabel, HIRE_TASK_KIND_LABELS } from "@/data/hiring/onboarding-template-model";
import { onboardingTemplateIdSchema, type TemplateTaskItem } from "@/data/hiring/onboarding-templates";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { RenameTemplateButton, RetireRestoreButton } from "../template-controls";
import { MoveButtons } from "@/components/onboarding/move-buttons";
import { moveTaskAction } from "../actions";
import { RemoveTaskButton } from "./remove-task-button";
import type { TaskFormValues } from "./task-dialog";
import { AddTaskButton, EditTaskButton } from "./task-dialog-buttons";

export const dynamic = "force-dynamic";

/**
 * Epic 8, story 8.3 (E08-REQ-16..20): one template's editor. Its tasks are
 * listed by due day, then the order the user set; each has Edit, Move up,
 * Move down and Remove. `onboarding.manage` only.
 */
export default async function OnboardingTemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = actorFromSession(await requireStaffSession());
  let template: TemplateDetail | null;
  let users: AssignableUser[];
  try {
    template = await getOnboardingTemplate(actor, id);
    users = await listAssignableUsers(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!template || !onboardingTemplateIdSchema.safeParse(id).success) notFound();
  const updatedAt = template.updatedAt.toISOString();

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link href="/settings/onboarding" className="w-fit text-sm font-semibold text-text underline underline-offset-4 hover:decoration-2">
          ← All templates
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <h2 className="m-0 break-words" data-testid="onboarding-template-title">
              {template.name}
            </h2>
            {template.retiredAt ? (
              <p className="text-sm text-text-muted" data-testid="retired-note">
                Retired. Not offered when starting onboarding. Restore it to offer it again.
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RenameTemplateButton template={{ id: template.id, name: template.name, updatedAt }} />
            <RetireRestoreButton template={{ id: template.id, name: template.name, updatedAt }} retired={template.retiredAt !== null} />
          </div>
        </div>
        <p className="max-w-[62ch] text-base">
          Tasks are listed by due day, then in the order you set. A due day counts from the person&apos;s start date: −14 is two weeks before, 0 is the start date, 30 is a month after.
        </p>
      </div>

      <div className="flex items-center justify-between gap-4">
        <h2>Tasks</h2>
        {template.retiredAt ? null : <AddTaskButton templateId={template.id} users={users} />}
      </div>

      {template.tasks.length === 0 ? (
        <p className="text-base">No tasks yet. Add the first one.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid="onboarding-tasks">
          {template.tasks.map((task, i) => (
            <li key={task.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3" data-testid="onboarding-task-row">
              <TaskSummary task={task} />
              <div className="flex flex-wrap items-center gap-2">
                <MoveButtons
                  id={task.id}
                  title={task.title}
                  canMoveUp={i > 0 && template.tasks[i - 1].dueDay === task.dueDay}
                  canMoveDown={i < template.tasks.length - 1 && template.tasks[i + 1].dueDay === task.dueDay}
                  move={moveTaskAction.bind(null, task.id)}
                  said="Task moved"
                  edges={{ first: "First of its due day", last: "Last of its due day" }}
                />
                <EditTaskButton taskId={task.id} users={users} values={toFormValues(task)} templateUpdatedAt={updatedAt} />
                <RemoveTaskButton taskId={task.id} title={task.title} />
              </div>
            </li>
          ))}
        </ol>
      )}
      <SavedMessage />
    </section>
  );
}

function toFormValues(t: TemplateTaskItem): TaskFormValues {
  return {
    title: t.title,
    details: t.details ?? "",
    assigneeKind: t.assigneeKind,
    assigneeUserId: t.assigneeUserId ?? "",
    dueDay: String(t.dueDay),
    onlyIfMinors: t.onlyIfMinors,
    onlyFor: t.onlyFor,
    gives: t.gives ?? "",
    hireTaskKind: t.hireTaskKind ?? "",
    file: t.file ? { id: t.file.id, fileName: t.file.fileName, byteSize: t.file.byteSize } : null,
  };
}


function TaskSummary({ task }: { task: TemplateTaskItem }) {
  const who =
    task.assigneeKind === "user"
      ? `${task.assigneeName ?? "A staff member"}${task.assigneeActive === false ? " (no longer active)" : task.assigneeStaff ? " · sees only their tasks" : ""}`
      : ASSIGNEE_LABELS[task.assigneeKind];
  const needsFile = task.hireTaskKind === "acknowledge" && !task.file;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <b className="break-words text-base" data-testid="onboarding-task-title">
          {task.title}
        </b>
        {task.onlyIfMinors ? <Chip>Only if the role works with minors</Chip> : null}
        {task.gives ? <Chip>Gives: {GIVES_LABELS[task.gives].toLowerCase()}</Chip> : null}
        {task.onlyFor.length > 0 ? <Chip>Only for: {task.onlyFor.map((f) => FIT_LABELS[f].toLowerCase()).join(", ")}</Chip> : null}
      </div>
      <p className="text-sm tabular-nums">
        <span className="font-semibold text-text-muted">{dueDayLabel(task.dueDay)}</span> · {who}
        {task.hireTaskKind ? <> · {HIRE_TASK_KIND_LABELS[task.hireTaskKind]}</> : null}
      </p>
      {task.details ? <p className="line-clamp-2 break-words text-sm text-text-muted">{task.details}</p> : null}
      {task.file ? (
        <p className="break-words text-sm">
          <span className="font-semibold text-text-muted">File</span>{" "}
          <a href={`/settings/onboarding/files/${task.file.id}`} target="_blank" rel="noreferrer" className="underline">
            {task.file.fileName}
          </a>{" "}
          · {formatFileSize(task.file.byteSize)}
        </p>
      ) : null}
      {needsFile ? (
        <p className="text-sm font-semibold text-text" data-testid="needs-file">
          <Chip variant="warning" className="mr-2">Needs a file</Chip>
          Attach the file the new hire will read.
        </p>
      ) : null}
    </div>
  );
}
