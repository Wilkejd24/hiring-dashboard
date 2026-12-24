import { Chip } from "@/app/ui/chip";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import type { WaitingRequest } from "@/src/access/communication-requests";
import { longDay, shortDay } from "@/src/communications/days";
import { NEED_LABELS } from "@/src/communications/request";

/** What waits for an answer. Each opens its own page, where it is answered. */
export function WaitingList({ today, requests }: { today: string; requests: WaitingRequest[] }) {
  if (requests.length === 0) return null;
  const ours = requests.filter((r) => r.turn !== "asker").length;
  return (
    <section aria-labelledby="requests-waiting" className="flex flex-col gap-2" data-testid="requests-waiting">
      <h2 id="requests-waiting" className="m-0 text-base">
        Requests waiting ({ours})
      </h2>
      <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3" data-testid="waiting-request">
            <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
              <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 break-words font-semibold">
                {r.what}
                {r.turn === "changed" ? <Chip variant="warning">Something changed</Chip> : r.turn === "asker" ? <Chip>Waiting for {r.asker}</Chip> : r.answerBy < today ? <Chip variant="warning">Answer was due {shortDay(r.answerBy)}</Chip> : null}
                {r.turn === "answer" && r.short ? <Chip variant="warning">Short notice</Chip> : null}
              </p>
              <p className="m-0 break-words text-sm text-text-muted">
                {r.asker} asked · {r.date ? longDay(r.date) : r.answers.when === "none" ? "Not an event" : "Date not sure yet"}
              </p>
              <p className="m-0 text-sm">{r.answers.needs.map((n) => NEED_LABELS[n]).join(", ")}</p>
            </div>
            <Link href={`/communications/requests/${r.id}`} className={button({ size: "sm", variant: r.turn === "asker" ? "secondary" : "primary" })}>
              {r.turn === "answer" ? "Answer" : "Open"}
              <span className="sr-only">: {r.what}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
