import { Chip } from "@/components/display/chip";
import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";
import type { WaitingRequest } from "@/data/access/communications-waiting";
import { monthDay, shortDay, WEEKDAY_NAMES, weekdayOf, addDays } from "@/data/communications/days";
import { NEED_LABELS } from "@/data/communications/request";
import { whenWords } from "@/data/communications/request-words";
import { List, Row } from "./rows";

/** Requests whose turn is ours, or theirs. Each opens its own page, where it is answered. */
export function WaitingList({ title, today, requests }: { title: string; today: string; requests: WaitingRequest[] }) {
  if (requests.length === 0) return null;
  const by = (day: string) => (day < today ? `Answer was due ${shortDay(day)}` : day === today ? "Answer today" : `Answer by ${day < addDays(today, 7) ? WEEKDAY_NAMES[weekdayOf(day)] : shortDay(day)}`);
  return (
    <List title={title} testId="requests-waiting">
      {requests.map((r) => (
        <Row key={r.id} testId="waiting-request" href={`/communications/requests/${r.id}`} title={r.what} line={[r.asker, r.answers.needs.map((n) => NEED_LABELS[n]).join(", "), whenWords(r.date, r.answers, monthDay)].filter(Boolean).join(" · ")}>
          {r.turn === "answer" && r.short ? <Chip variant="warning">Short notice</Chip> : null}
          {r.turn === "asker" ? <Chip>Waiting for {r.asker}</Chip> : r.turn === "changed" ? <Chip variant="warning">Wrote back</Chip> : <Chip variant={r.answerBy < today ? "danger" : "warning"}>{by(r.answerBy)}</Chip>}
          <Link href={`/communications/requests/${r.id}`} className={button({ size: "sm", variant: r.turn === "asker" ? "secondary" : "primary" })}>
            {r.turn === "answer" ? "Answer" : "Open"}
            <span className="sr-only">: {r.what}</span>
          </Link>
        </Row>
      ))}
    </List>
  );
}
