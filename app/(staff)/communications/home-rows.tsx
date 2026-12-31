import { LOGO } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { listMyJobs } from "@/data/access/communications-answers";
import { listMyDrafts } from "@/data/access/communications-design";
import { listUnseenAnswers } from "@/data/access/communications-requests";
import { listWaitingRequests } from "@/data/access/communications-waiting";
import { getToDo, type ToDo } from "@/data/access/communications";
import type { DesignStep } from "@/data/communications/design";
import { monthDay } from "@/data/communications/days";
import { dueWords } from "@/data/communications/due";
import { REQUEST_STATUS_WORDS } from "@/data/communications/model";
import { can } from "@/data/identity/permissions";
import type { StaffSession } from "@/data/identity/session";
import { moduleAccent } from "@/components/appearance/module-colors";

const ANSWERS = 3;
const DUE = 3;
const JOBS = 3;

/** One's own work that is due within two days or late (story 22.2), by day. */
function ownDue(work: ToDo) {
  const places = work.places.map((p) => ({ key: p.itemPlaceId, ownerId: p.ownerId, title: p.title, what: p.placeName, due: p.due, day: p.day }));
  return places.filter((j) => j.ownerId === work.me && j.due.kind !== "later").sort((a, b) => a.day.localeCompare(b.day));
}

/** What a design asks of the person who has it. */
function stepWords(step: DesignStep) {
  const day = step.day ? monthDay(step.day) : "";
  if (step.state === "to_send") return day ? (step.late ? `Send it now, was ${day}` : `Send it by ${day}`) : "Send it to the design team";
  if (step.facts === "wrong") return "The person who asked says something is wrong on the draft";
  const due = step.late ? `Late from the design team, was ${day}` : `With the design team, due ${day}`;
  return step.facts === "right" ? `The facts are right · ${due}` : due;
}

/**
 * The module's rows in Home's "Needs you": requests waiting (story 22.3) and one's own due work (story 22.2), for those
 * with manage access, and answers the signed-in person has not seen. Someone without the module gets the jobs
 * they were given and nothing else (story 19.22). A refusal since then draws nothing.
 */
export async function communicationRows(staff: StaffSession): Promise<React.ReactElement[]> {
  const actor = actorFromSession(staff);
  try {
    const open = can(staff, "communications.view");
    const manages = open && can(staff, "communications.manage");
    const [waiting, work, unseen, making, checks] = await Promise.all([manages ? listWaitingRequests(actor) : null, manages ? getToDo(actor) : null, open ? listUnseenAnswers(actor) : [], listMyJobs(actor), open ? listMyDrafts(actor) : []]);
    const count = waiting?.requests.filter((r) => r.turn !== "asker").length ?? 0;
    const due = work ? ownDue(work) : [];
    // Without the module there is no other page that lists them.
    const shown = open ? JOBS : making.jobs.length;
    return [
      ...(count > 0
        ? [<Row key="waiting" title={count === 1 ? "1 request waiting" : `${count} requests waiting`} line="Communications" href="/communications/requests" action="Review" of="requests waiting" />]
        : []),
      ...checks.slice(0, ANSWERS).map((r) => (
        <Row key={`check-${r.id}`} title={`Check the draft: ${r.what}`} line="Are the facts right? · Communications" href={`/communications/requests/${r.id}`} action="Check" of={`the draft for ${r.what}`} />
      )),
      // Told as soon as they are given: the person may have nothing else in this module (story 22.6).
      ...making.jobs.slice(0, shown).map((j) => (
        <Row key={`job-${j.id}`} title={`${j.name}: ${j.what}`} line={`${j.step ? stepWords(j.step) : j.dueOn ? (j.dueOn < making.today ? `Late, was ${monthDay(j.dueOn)}` : `By ${monthDay(j.dueOn)}`) : "No day set"} · Communications`} href={`/communications/requests/${j.requestId}`} action="Open" of={`${j.name} for ${j.what}`} />
      )),
      ...(making.jobs.length > shown ? [<Row key="more-jobs" title={`${making.jobs.length - shown} more to make`} line="Communications" href={manages ? "/communications/requests?show=jobs" : "/communications/requests"} action="Open" of="everything you have to make" />] : []),
      ...due.slice(0, DUE).map((j) => (
        <Row key={j.key} title={j.title} line={`${j.what} · ${dueWords(j.due, work!.today)} · Communications`} href="/communications" action="Open" of={`your work on ${j.title}`} />
      )),
      ...(due.length > DUE ? [<Row key="more-due" title={`${due.length - DUE} more to get ready`} line="Communications" href="/communications" action="Open" of="the rest of your work" />] : []),
      ...unseen.slice(0, ANSWERS).map((r) => (
        // A question asked after the yes reads as a question, not as the answer (story 22.15).
        <Row key={r.id} title={`${REQUEST_STATUS_WORDS[r.asked ? "asked" : r.status]}: ${r.what}`} line="Your request · Communications" href={`/communications/requests/${r.id}`} action="See" of={`the ${r.asked ? "question" : "answer"} about ${r.what}`} />
      )),
      ...(unseen.length > ANSWERS
        ? [<Row key="more" title={`${unseen.length - ANSWERS} more ${unseen.slice(ANSWERS).some((r) => r.asked) ? "to read" : "answered"}`} line="Your requests · Communications" href={manages ? "/communications/requests?show=asked" : "/communications/requests"} action="See" of="your other answers" />]
        : []),
    ];
  } catch (error) {
    if (isAccessRefused(error)) return [];
    throw error;
  }
}

function Row({ title, line, href, action, of }: { title: string; line: string; href: string; action: string; of: string }) {
  return (
    <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="home-communications">
      <div className="flex gap-3 min-[760px]:items-center">
        <span className="mt-0.5 flex shrink-0 min-[760px]:mt-0" style={{ color: moduleAccent("communications") }}>
          <LOGO.communications size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-3 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between">
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="m-0 break-words font-semibold">{title}</p>
            <p className="m-0 text-sm text-text-muted">{line}</p>
          </div>
          <Link href={href} prefetch={false} className={`${button({ variant: "secondary" })} shrink-0`}>
            {action}
            <span className="sr-only"> {of}</span>
          </Link>
        </div>
      </div>
    </li>
  );
}
