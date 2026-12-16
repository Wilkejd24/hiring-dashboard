import Link from "next/link";
import { notFound } from "next/navigation";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getOnboardingTemplate, listAssignableUsers, type AssignableUser, type TemplateDetail } from "@/src/access/onboarding-templates";
import { formatFileSize } from "@/src/core/document-types";
import { ASSIGNEE_LABELS, dueDayLabel, HIRE_TASK_KIND_LABELS } from "@/src/hiring/onboarding-template-model";
import { onboardingTemplateIdSchema, type TemplateTaskItem } from "@/src/hiring/onboarding-templates";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../../refused";
import { SavedMessage } from "../../../roles/ui";
import { RenameTemplateButton, RetireRestoreButton } from "../template-controls";
import { AddTaskButton, EditTaskButton, MoveTaskButtons, RemoveTaskButton, type TaskFormValues } from "./task-controls";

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
        <Link href="/settings/onboarding" className="w-fit text-sm font-semibold text-charcoal underline underline-offset-4 hover:decoration-2">
          ← All templates
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="break-words text-3xl" data-testid="onboarding-template-title">
              {template.name}
            </h1>
            {template.retiredAt ? (
              <p className="text-sm text-[#6d6a66]" data-testid="retired-note">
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
        <h2 className="text-xl">Tasks</h2>
        {template.retiredAt ? null : <AddTaskButton templateId={template.id} users={users} />}
      </div>

      {template.tasks.length === 0 ? (
        <p className="text-base">No tasks yet. Add the first one.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-alabaster rounded-md border border-alabaster bg-white" data-testid="onboarding-tasks">
          {template.tasks.map((task, i) => (
            <li key={task.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3" data-testid="onboarding-task-row">
              <TaskSummary task={task} />
              <div className="flex flex-wrap items-center gap-2">
                <MoveTaskButtons
                  taskId={task.id}
                  title={task.title}
                  canMoveUp={i > 0 && template.tasks[i - 1].dueDay === task.dueDay}
                  canMoveDown={i < template.tasks.length - 1 && template.tasks[i + 1].dueDay === task.dueDay}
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
    onlyIfMinisterial: t.onlyIfMinisterial,
    hireTaskKind: t.hireTaskKind ?? "",
    file: t.file ? { id: t.file.id, fileName: t.file.fileName, byteSize: t.file.byteSize } : null,
  };
}

const badge = "inline-block whitespace-nowrap rounded-full border border-alabaster bg-porcelain px-2 py-0.5 text-xs font-semibold text-espresso";

function TaskSummary({ task }: { task: TemplateTaskItem }) {
  const who =
    task.assigneeKind === "user"
      ? `${task.assigneeName ?? "A staff member"}${task.assigneeActive === false ? " (no longer active)" : ""}`
      : ASSIGNEE_LABELS[task.assigneeKind];
  const needsFile = task.hireTaskKind === "acknowledge" && !task.file;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <b className="break-words text-base" data-testid="onboarding-task-title">
          {task.title}
        </b>
        {task.onlyIfMinors ? <span className={badge}>Only if the role works with minors</span> : null}
        {task.onlyIfMinisterial ? <span className={badge}>Only if the role is ministerial</span> : null}
      </div>
      <p className="text-sm tabular-nums">
        <span className="font-semibold text-espresso">{dueDayLabel(task.dueDay)}</span> · {who}
        {task.hireTaskKind ? <> · {HIRE_TASK_KIND_LABELS[task.hireTaskKind]}</> : null}
      </p>
      {task.details ? <p className="line-clamp-2 break-words text-sm text-[#6d6a66]">{task.details}</p> : null}
      {task.file ? (
        <p className="break-words text-sm">
          <span className="font-semibold text-espresso">File</span>{" "}
          <a href={`/settings/onboarding/files/${task.file.id}`} target="_blank" rel="noreferrer" className="underline">
            {task.file.fileName}
          </a>{" "}
          · {formatFileSize(task.file.byteSize)}
        </p>
      ) : null}
      {needsFile ? (
        <p className="text-sm font-semibold text-charcoal" data-testid="needs-file">
          <span className="mr-2 inline-block rounded-full border border-clay bg-porcelain px-2 py-0.5 text-xs">Needs a file</span>
          Attach the file the new hire will read.
        </p>
      ) : null}
    </div>
  );
}
