import { Suspense } from "react";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { readPortal } from "@/data/access/portal";
import type { MyTasks } from "@/data/access/my-tasks";
import { listTasksWithSteps } from "@/data/access/offboarding-own";
import { countLateLeaving } from "@/data/access/offboarding-counts";
import { countLateTasksForHome } from "@/data/access/onboarding-staff";
import { isRateCheckDue } from "@/data/access/receipts-setup";
import { getTimeOffHome } from "@/data/access/time-off-views";
import { getToday, type TodayData } from "@/data/access/today";
import { churchDate } from "@/data/core/church-date";
import { homeWaiting, needsYouTotal } from "@/data/hiring/needs-you-total";
import { can } from "@/data/identity/permissions";
import { requireStaffSession, type StaffSession } from "@/data/identity/session";
import { readProgress } from "@/data/access/getting-started";
import { communicationRows } from "../communications/home-rows";
import { GettingStartedCard } from "../getting-started/card";
import { cardFor, stepsFor } from "@/components/getting-started/steps";
import { greeting, longDate } from "@/components/formatting/greeting";
import { modulesFor, type PortalModule } from "@/components/menu/modules";
import { readReceiptsHome, receiptsNeedChecking, ReceiptsHome, ReceiptsHomeSkeleton } from "../receipts/home-card";
import { financeInUse } from "@/components/menu/receipts-open";
import { Refused } from "@/components/display/refused";
import { HomeListSkeleton } from "./skeletons";
import { TodayNumber } from "@/components/menu/menu-counts";
import { timeOffRows } from "../time-off/home-rows";
import { WhosOffSection } from "../time-off/whos-off";
import { NeedsYou } from "../today/needs-you-list";
import { dueSoon, HomeTasks } from "./my-tasks";
import { ButtonTile, Notice, Resources } from "./portal";

export const dynamic = "force-dynamic";

/** What the one Today read gave; `null` when it was refused (a demotion since the request began). */
type Read = Promise<TodayData | null>;

/**
 * Story 19.2: the staff portal home. Nothing is waited for before the greeting. The reads run at once, and the page
 * appears from the top down as they arrive, so nothing already on screen moves: the notice and an admin's buttons, then
 * "Needs you today", then Receipts and the links. "Needs you today" uses the Today read, made once; someone with no
 * module causes no hiring read at all.
 * Story 19.3: the notice and links, read once, for everyone signed in. A section with nothing in it is not drawn.
 * Story 19.26: no tiles for the modules, the menu has them. Late onboarding tasks are a row of "Needs you today".
 * Story 20.3: someone who does not manage hiring and onboarding sees the tasks given to them; for a manager they are in Today.
 * Story 20.4: that includes an interviewer, whose tasks join their own "Needs you today" under one heading.
 * Story 19.10: "Getting started", until it is hidden or done.
 * Epic 24: time off, read only once the portal read says it is set up. Requests to answer come first among the other rows.
 * Story 22.3: requests waiting and unseen answers are rows of the same list.
 */
export default async function Home() {
  // The layout has asked for all three already (each is read once a request).
  const staff = await requireStaffSession();
  const modules = modulesFor(staff);
  const finance = await financeInUse();
  const now = new Date();
  const has = (key: PortalModule["key"]) => modules.some((m) => m.key === key);
  const today = has("hiring") ? started(readToday(staff, now)) : null;
  const portal = started(readPortal(actorFromSession(staff), now));
  // Story 26.8: offboarding steps are here for everyone who has one, managers included.
  const tasks = started(listTasksWithSteps(actorFromSession(staff), !(can(staff, "candidate.manage") && can(staff, "onboarding.manage")), now));
  // After Today and the own tasks: what their rows already hold is not counted again.
  const late = started(Promise.all([today, tasks]).then(([data, own]) => readLate(staff, data, own, now)));
  // Story 21.1: for those who set up receipts, once more than the admins have them.
  const rateDue = started(isRateCheckDue(actorFromSession(staff), now));
  // With or without Communications: a job given to them is theirs to do (story 19.22).
  const others = started(communicationRows(staff));
  const progress = started(readProgress(actorFromSession(staff)));
  const timeOff = started(portal.then(({ timeOff: on }) => (on ? readTimeOff(staff, now) : null)));
  // Receipts is drawn last, so it is read after these: started with them it would take connections Today reads beside.
  const receipts = has("receipts") ? started(Promise.allSettled([portal, tasks, rateDue, others, progress, timeOff]).then(() => readReceiptsHome(staff, now))) : null;
  const reads: Reads = { portal, progress, today, late, tasks, rateDue, others, timeOff, receipts };
  return (
    <section className="flex flex-col gap-7 min-[760px]:px-2" data-testid="home">
      <header className="flex flex-col gap-1">
        <h1 data-testid="today-greeting">{greeting(staff.name, now)}</h1>
        <p className="text-sm text-text-muted">{longDate.format(now)}</p>
      </header>
      {/* No stand-in here: whether there is a notice or a button is not known yet. */}
      <Suspense fallback={<i hidden data-more="" />}>
        <Top staff={staff} modules={modules} finance={finance} reads={reads} now={now} />
      </Suspense>
    </section>
  );
}

type TimeOff = { rows: Awaited<ReturnType<typeof getTimeOffHome>> };

/** Home's reads, on their way. Null: not this person's to read. */
type Reads = {
  portal: ReturnType<typeof readPortal>;
  progress: ReturnType<typeof readProgress>;
  today: Read | null;
  late: Promise<number>;
  tasks: Promise<MyTasks>;
  rateDue: Promise<boolean>;
  others: ReturnType<typeof communicationRows> | null;
  /** Null: not set up. */
  timeOff: Promise<TimeOff | null>;
  receipts: ReturnType<typeof readReceiptsHome> | null;
};

/** Marks a read handled: it is awaited where it is drawn, which may be after it has failed. */
function started<T>(read: Promise<T>): Promise<T> {
  read.catch(() => {});
  return read;
}

/** The notice and an admin's buttons, then everything under them. */
async function Top({ staff, modules, finance, reads, now }: { staff: StaffSession; modules: PortalModule[]; finance: boolean; reads: Reads; now: Date }) {
  const [{ links, notice }, progress] = await Promise.all([reads.portal, reads.progress]);
  const steps = stepsFor(modules, finance);
  const buttons = links.filter((l) => l.place === "button");
  return (
    <>
      {notice ? <Notice notice={notice} /> : null}
      <GettingStartedCard steps={steps} progress={progress} guides={links.some((l) => l.place === "guide")} />
      {buttons.length > 0 ? (
        // One button alone keeps its own width; two or more share the row.
        <ul className={`m-0 grid list-none grid-cols-1 gap-3 p-0 min-[760px]:gap-4 ${buttons.length > 1 ? "min-[760px]:grid-cols-[repeat(auto-fit,minmax(260px,1fr))]" : "min-[760px]:grid-cols-[repeat(auto-fill,minmax(260px,1fr))]"}`} data-testid="home-buttons">
          {buttons.map((l) => (
            <ButtonTile key={l.id} link={l} />
          ))}
        </ul>
      ) : null}
      {/* Someone without hiring often has nothing here, so no stand-in is drawn for them. */}
      <Suspense fallback={reads.today ? <HomeListSkeleton /> : <i hidden data-more="" />}>
        <Needs finance={finance} card={cardFor(steps, progress) !== null} reads={reads} now={now} />
      </Suspense>
    </>
  );
}

/** "Needs you today", then everything under it. */
async function Needs({ finance, card, reads, now }: { finance: boolean; /** "Getting started" is on the page. */ card: boolean; reads: Reads; now: Date }) {
  const [{ links, timeOffDecides }, data, tasks, rateDue, others, late, timeOff] = await Promise.all([reads.portal, reads.today, reads.tasks, reads.rateDue, reads.others ?? [], reads.late, reads.timeOff]);
  const asked = timeOff?.rows ? timeOffRows(timeOff.rows) : [];
  // Rows that are not from the Today read.
  const extra = late > 0 || rateDue || others.length > 0 || asked.length > 0;
  // A demotion since the request began: said, not drawn as an empty list.
  const refused = reads.today !== null && !data;
  const listed = extra || (data ? data.today.length + data.waiting.length + data.newByRole.length > 0 : false);
  // Story 19.26: the one line, wherever nothing needs them: not beside "Getting started", nor a receipt to check.
  // The receipts read is waited for only when there is no row.
  const nothing = !refused && !listed && !(dueSoon(tasks).length > 0) && !card && !(reads.receipts && (await receiptsNeedChecking(reads.receipts)));
  const rows = <NeedsYou today={data?.today ?? []} waiting={data?.waiting ?? []} newByRole={data?.newByRole ?? []} late={late} rateDue={rateDue} others={[...asked, ...others]} />;
  return (
    <>
      {refused ? <Refused /> : data || extra ? rows : null}
      {data ? <TodayNumber count={needsYouTotal(data)} drawn={{}} /> : null}
      {/* Where the list mounts, it mounts the saved message too (once per page). */}
      {!refused ? <HomeTasks tasks={tasks} alone={nothing} beside={Boolean(data) || extra} headed={!listed} /> : null}
      {timeOff ? <WhosOffSection today={churchDate(now)} data={timeOff.rows} decides={timeOffDecides} /> : null}
      {/* Story 19.6: under "Needs you today", above Guides. */}
      {reads.receipts ? (
        <Suspense fallback={<ReceiptsHomeSkeleton />}>
          <ReceiptsHome read={reads.receipts} now={now} financeInUse={finance} />
          <Resources links={links} />
        </Suspense>
      ) : (
        <Resources links={links} />
      )}
    </>
  );
}

async function readTimeOff(staff: StaffSession, now: Date): Promise<TimeOff | null> {
  try {
    return { rows: await getTimeOffHome(actorFromSession(staff), now) };
  } catch (error) {
    if (isAccessRefused(error)) return null;
    throw error;
  }
}

async function readToday(staff: StaffSession, now: Date): Read {
  try {
    return await getToday(actorFromSession(staff), now);
  } catch (error) {
    if (isAccessRefused(error)) return null;
    throw error;
  }
}

/** Late onboarding tasks that no row of their own already says (story 19.26). */
async function readLate(staff: StaffSession, data: TodayData | null, tasks: MyTasks, now: Date): Promise<number> {
  const listed = {
    taskIds: dueSoon(tasks).map((t) => t.id),
    applicationIds: data ? homeWaiting(data.today, data.waiting).flatMap((r) => (r.person && r.lines.some((l) => l.kind === "task_due") ? [r.person.applicationId] : [])) : [],
  };
  try {
    const actor = actorFromSession(staff);
    // Story 26.5: with no Onboarding module there may still be an offboarding they run.
    return await (can(staff, "onboarding.view") ? countLateTasksForHome(actor, listed, now) : countLateLeaving(actor, listed.taskIds, now));
  } catch (error) {
    if (isAccessRefused(error)) return 0;
    throw error;
  }
}
