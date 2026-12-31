import { longDay, monthDay } from "@/data/communications/days";
import type { Deadlines } from "@/data/communications/deadlines";
import { noticeFor, readyBy, tellFrom, type Answers, type Need } from "@/data/communications/request";

/** Whether there is time enough, said kindly. It never stops anyone. */
export function HowEarly({ need, answers, date, today, deadlines }: { need: Need; answers: Answers; date: string | null; today: string; deadlines: Deadlines }) {
  const notice = noticeFor(need, answers, date, today, deadlines);
  if (!notice) return null;
  // Before it is said what to make there is no telling how long it takes.
  if ((need === "design" && !answers.text.size && !answers.lists.pieces?.length) || (need === "video" && !answers.text.videoKind)) return null;
  if (notice.late) {
    return (
      <p role="status" className="m-0 rounded-(--radius) bg-warning-bg px-4 py-3 text-sm text-warning-text" data-testid="how-early">
        We ask for {notice.weeks === 1 ? "1 week" : `${notice.weeks} weeks`}
        {notice.season ? `, and one more around ${notice.season}` : ""}. {monthDay(notice.safe)} is safer than {monthDay(notice.needed)}. You can still send it.
      </p>
    );
  }
  const by = need === "tell" ? null : readyBy(need, answers, date, today, deadlines);
  const from = tellFrom(answers, date, today, deadlines);
  return (
    <p role="status" className="m-0 text-sm text-text-muted" data-testid="how-early">
      {need === "tell"
        ? answers.text.tellFrom ? "That gives us plenty of time." : from ? `If you leave this blank, we’ll plan on starting around ${longDay(from)}.` : null
        : by ? `We’ll aim to have it ready by ${longDay(by)}${answers.needs.includes("tell") ? ", before we start telling people" : ""}.` : null}
    </p>
  );
}
