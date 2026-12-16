import Link from "next/link";
import type { HireTaskView } from "@/src/hiring/new-hire-tasks";
import { formatChurchDate } from "../../../(staff)/format";

const KIND_LABEL = { acknowledge: "Read and sign off", upload: "Send a file", details: "Give your details", tick: "Just do it" } as const;

/**
 * The new hire's own tasks as a list of links to `/my/welcome-tasks/<taskId>` (E08-REQ-36, 39). A plain server
 * component for the Welcome view (story 8.5) to render; one column, 44px rows. Done tasks stay listed, marked Done.
 */
export function WelcomeTaskList({ tasks }: { tasks: HireTaskView[] }) {
  if (tasks.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2" data-testid="welcome-task-list">
      {tasks.map((t) => (
        <li key={t.id}>
          <Link href={`/my/welcome-tasks/${t.id}`} className="flex min-h-11 flex-col gap-1 rounded-lg border border-alabaster bg-white p-4 no-underline" data-testid="welcome-task-link">
            <span className="break-words font-bold text-charcoal">{t.title}</span>
            <span className="text-sm text-espresso">
              {KIND_LABEL[t.kind]} · {t.state === "done" ? "Done" : `Due ${formatChurchDate(t.dueDate)}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
