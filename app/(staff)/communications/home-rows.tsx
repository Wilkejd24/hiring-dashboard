import { Megaphone } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { listAllJobs, listMyJobs } from "@/src/access/communication-answers";
import { listMyDrafts } from "@/src/access/communications-design";
import { listUnseenAnswers, listWaitingRequests } from "@/src/access/communication-requests";
import { getToDo, type ToDo } from "@/src/access/communications";
import type { DesignStep } from "@/src/communications/design";
import { monthDay } from "@/src/communications/days";
import { dueWords } from "@/src/communications/due";
import { REQUEST_STATUS_WORDS } from "@/src/communications/model";
import { can } from "@/src/identity/permissions";
import type { StaffSession } from "@/src/identity/session";
import { moduleAccent } from "../module-colors";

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
  return step.late ? `Draft late, was ${day}` : `With the design team, draft due ${day}`;
}

/**
 * The module's rows in Home's "Needs you": requests waiting (story 22.3) and one's own due work (story 22.2), for those
 * with manage access, and answers the signed-in person has not seen. Call it only while the module is open to them. A refusal since then draws nothing.
 */
export async function communicationRows(staff: StaffSession): Promise<React.ReactElement[]> {
  const actor = actorFromSession(staff);
  try {
    const manages = can(staff, "communications.manage");
    const [waiting, work, unseen, own, all, checks] = await Promise.all([manages ? listWaitingRequests(actor) : null, manages ? getToDo(actor) : null, listUnseenAnswers(actor), listMyJobs(actor), manages ? listAllJobs(actor) : null, listMyDrafts(actor)]);
    // A draft waits for a yes from whoever handles requests, whoever has the job (story 22.7).
    const toApprove = all?.jobs.filter((j) => j.step?.state === "draft_back") ?? [];
    const making = { today: own.today, jobs: own.jobs.filter((j) => !toApprove.some((d) => d.id === j.id)) };
    const count = waiting?.requests.filter((r) => r.turn !== "asker").length ?? 0;
    const due = work ? ownDue(work) : [];
    return [
      ...(count > 0
        ? [<Row key="waiting" title={count === 1 ? "1 request waiting" : `${count} requests waiting`} line="Communications" href="/communications/to-do" action="Review" of="requests waiting" />]
        : []),
      ...toApprove.slice(0, JOBS).map((j) => (
        <Row key={`approve-${j.id}`} title={`Approve the design: ${j.what}`} line={j.step?.facts === "wrong" ? "The person who asked says something is wrong · Communications" : "The draft is back · Communications"} href={`/communications/requests/${j.requestId}`} action="Look" of={`the draft for ${j.what}`} />
      )),
      ...(toApprove.length > JOBS ? [<Row key="more-approve" title={`${toApprove.length - JOBS} more to approve`} line="Communications" href="/communications/to-do" action="Open" of="the other drafts" />] : []),
      ...checks.slice(0, ANSWERS).map((r) => (
        <Row key={`check-${r.id}`} title={`Check the draft: ${r.what}`} line="Are the facts right? · Communications" href={`/communications/requests/${r.id}`} action="Check" of={`the draft for ${r.what}`} />
      )),
      // Told as soon as they are given: the person may have nothing else in this module (story 22.6).
      ...making.jobs.slice(0, JOBS).map((j) => (
        <Row key={`job-${j.id}`} title={`${j.name}: ${j.what}`} line={`${j.step ? stepWords(j.step) : j.dueOn ? (j.dueOn < making.today ? `Late, was ${monthDay(j.dueOn)}` : `By ${monthDay(j.dueOn)}`) : "No day set"} · Communications`} href={`/communications/requests/${j.requestId}`} action="Open" of={`${j.name} for ${j.what}`} />
      )),
      ...(making.jobs.length > JOBS ? [<Row key="more-jobs" title={`${making.jobs.length - JOBS} more to make`} line="Communications" href="/communications/requests" action="Open" of="everything you have to make" />] : []),
      ...due.slice(0, DUE).map((j) => (
        <Row key={j.key} title={j.title} line={`${j.what} · ${dueWords(j.due, work!.today)} · Communications`} href="/communications/to-do" action="Open" of={`To do for ${j.title}`} />
      )),
      ...(due.length > DUE ? [<Row key="more-due" title={`${due.length - DUE} more to do`} line="Communications" href="/communications/to-do" action="Open" of="your other work in To do" />] : []),
      ...unseen.slice(0, ANSWERS).map((r) => (
        <Row key={r.id} title={`${REQUEST_STATUS_WORDS[r.status]}: ${r.what}`} line="Your request · Communications" href={`/communications/requests/${r.id}`} action="See" of={`the answer about ${r.what}`} />
      )),
      ...(unseen.length > ANSWERS
        ? [<Row key="more" title={`${unseen.length - ANSWERS} more answered`} line="Your requests · Communications" href="/communications/requests" action="See" of="your other answers" />]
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
          <Megaphone size={20} />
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
