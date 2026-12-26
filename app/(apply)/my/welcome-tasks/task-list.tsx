import Link from "@/components/controls/link";
import type { HireTaskView } from "@/data/hiring/new-hire-task-views";
import { chipClass } from "@/components/display/chip";
import { formatChurchDate } from "@/components/formatting/format";

const KIND_LABEL = { acknowledge: "Read and sign off", upload: "Send a file", details: "Give your details", tick: "Just do it" } as const;

/**
 * The new hire's own tasks as a list of links to `/my/welcome-tasks/<taskId>` (E08-REQ-36, 39). A plain server
 * component for the Welcome view (story 8.5) to render; one column, 44px rows. Done tasks stay listed, marked Done.
 */
export function WelcomeTaskList({ tasks, preview = false }: { tasks: HireTaskView[]; preview?: boolean }) {
  if (tasks.length === 0) return null;
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="welcome-task-list">
      {tasks.map((t) => {
        const box = "flex min-h-11 flex-col gap-1 rounded-(--radius-lg) border border-border bg-surface p-4 no-underline";
        const body = (
          <>
            <span className="break-words font-bold text-text">{t.title}</span>
            <span className="text-sm text-text-muted">
              {KIND_LABEL[t.kind]} ·{" "}
              <span className={chipClass(t.state === "done" ? "success" : t.notReady ? "neutral" : "accent")}>
                {t.state === "done" ? "Done" : t.notReady ? "Not ready yet" : `Due ${formatChurchDate(t.dueDate)}`}
              </span>
            </span>
          </>
        );
        return (
          <li key={t.id}>
            {preview ? (
              <div className={box}>{body}</div>
            ) : (
              <Link href={`/my/welcome-tasks/${t.id}`} className={`${box} hover:bg-surface-subtle hover:no-underline`} data-testid="welcome-task-link">
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
