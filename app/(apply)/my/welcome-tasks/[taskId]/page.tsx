import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { APPLICANT_COOKIE } from "@/data/access/applicant";
import { getWelcomeTask } from "@/data/access/new-hire-tasks";
import { TASK_NOT_READY } from "@/data/hiring/hire-page-model";
import { formatChurchDate } from "@/components/formatting/format";
import { AcknowledgeForm, BackLink, DetailsForm, TickForm, UploadForm } from "./task-forms";

export const dynamic = "force-dynamic";

export const metadata = { title: "Your task · Christ Community Church", robots: { index: false, follow: false } };

/**
 * One of the new hire's own tasks (E08-REQ-40..45, 39): read and acknowledge, upload, give your details or tick.
 * The task must belong to the application the `hd_applicant` cookie's link opens (INV-8); anything else is a 404.
 * A link that no longer works goes through `/my/forget`. Never indexed.
 */
export default async function WelcomeTaskPage({ params }: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await params;
  const token = (await cookies()).get(APPLICANT_COOKIE)?.value;
  const ip = (await headers()).get("cf-connecting-ip")?.trim() || null;
  const page = await getWelcomeTask(token, taskId, { ip });
  if (page.state === "refused") redirect("/my/forget");
  if (page.state === "missing") notFound();
  const { task, details } = page;
  const done = task.state === "done";
  return (
    <article className="flex flex-col gap-5" data-testid="welcome-task">
      <BackLink />
      <div>
        <p className="eyebrow">Your task</p>
        <h1 className="break-words text-3xl" data-testid="welcome-task-title">
          {task.title}
        </h1>
        <p className="mt-2 text-text-muted">Due {formatChurchDate(task.dueDate)}</p>
        {task.details ? <p className="mt-3 whitespace-pre-line break-words">{task.details}</p> : null}
      </div>
      {task.notReady ? (
        <p className="m-0" data-testid="welcome-task-not-ready">
          {TASK_NOT_READY}
        </p>
      ) : task.kind === "acknowledge" ? (
        <AcknowledgeForm taskId={task.id} hasFile={task.file !== null} done={done} />
      ) : null}
      {task.kind === "tick" ? <TickForm taskId={task.id} done={done} /> : null}
      {task.kind === "upload" ? <UploadForm taskId={task.id} done={done} fileName={task.uploadedFileName} /> : null}
      {task.kind === "details" ? <DetailsForm taskId={task.id} done={done} canCorrect={task.canCorrect} initial={details} /> : null}
    </article>
  );
}
