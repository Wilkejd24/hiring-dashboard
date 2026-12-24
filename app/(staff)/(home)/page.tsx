import { Suspense } from "react";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { readPortal } from "@/src/access/portal";
import { listMyTasks, type MyTasks } from "@/src/access/my-tasks";
import { listNewHires, type NewHires } from "@/src/access/onboarding-staff";
import { isRateCheckDue } from "@/src/access/receipts-setup";
import { getToday, type TodayData } from "@/src/access/today";
import Link from "@/app/ui/link";
import { ClipboardCheck, Megaphone, Receipt, Users } from "@/app/ui/icons";
import { can } from "@/src/identity/permissions";
import { requireStaffSession, type StaffSession } from "@/src/identity/session";
import { readProgress } from "@/src/access/getting-started";
import { communicationsOpenTo } from "../communications-open";
import { communicationRows } from "../communications/home-rows";
import { GettingStartedCard } from "../getting-started/card";
import { stepsFor } from "../getting-started/steps";
import { greeting, longDate } from "../greeting";
import { modulesFor, type PortalModule } from "../modules";
import { readReceiptsHome, ReceiptsHome, ReceiptsHomeSkeleton } from "../receipts/home-card";
import { financeInUse, receiptsOpenTo } from "../receipts-open";
import { Refused } from "../refused";
import { HomeListSkeleton } from "../skeletons";
import { NeedsYou } from "../today/needs-you-list";
import { HomeTasks } from "./my-tasks";
import { ButtonTile, Notice, Resources } from "./portal";

export const dynamic = "force-dynamic";

/** What the one Today read gave; `null` when it was refused (a demotion since the request began). */
type Read = Promise<TodayData | null>;

/**
 * Story 19.2: the staff portal home. Nothing is waited for before the greeting. The reads run at once, and the page
 * appears from the top down as they arrive, so nothing already on screen moves: the notice and tiles, then "Needs you
 * today", then Receipts and the links. "Needs you today" uses the Today read, made once and shared by the tile and the
 * list; someone with no module causes no hiring read at all.
 * Story 19.3: the notice and links, read once, for everyone signed in. A section with nothing in it is not drawn.
 * Story 20.2: the Onboarding tile's counts are the New hires list's own read.
 * Story 20.3: someone who does not manage hiring sees the tasks given to them; for a manager they are in Today.
 * Story 20.4: that includes an interviewer, whose tasks join their own "Needs you today" under one heading.
 * Story 19.10: "Getting started", until it is hidden or done.
 * Story 22.3: requests waiting and unseen answers are rows of the same list.
 */
export default async function Home() {
  // The layout has asked for all three already (each is read once a request).
  const staff = await requireStaffSession();
  const modules = modulesFor(staff, ...(await Promise.all([receiptsOpenTo(), communicationsOpenTo()])));
  // Story 21.10: already read, with who Receipts is open to.
  const finance = await financeInUse();
  const now = new Date();
  const has = (key: PortalModule["key"]) => modules.some((m) => m.key === key);
  const today = has("hiring") ? started(readToday(staff, now)) : null;
  const hires = has("onboarding") ? started(readNewHires(staff, now)) : null;
  const portal = started(readPortal(actorFromSession(staff), now));
  const tasks = can(staff.appRole, "candidate.manage") ? null : started(listMyTasks(actorFromSession(staff), now));
  // Story 21.1: for those who set up receipts, once the module is open to everyone.
  const rateDue = started(isRateCheckDue(actorFromSession(staff), now));
  const others = has("communications") ? started(communicationRows(staff)) : null;
  const progress = started(readProgress(actorFromSession(staff)));
  // Receipts is drawn last, so it is read after these: started with them it would take connections Today reads beside.
  const receipts = has("receipts") ? started(Promise.allSettled([portal, tasks, rateDue, others, progress]).then(() => readReceiptsHome(staff, now))) : null;
  const reads: Reads = { portal, progress, today, hires, tasks, rateDue, others, receipts };
  return (
    <section className="flex flex-col gap-7 min-[760px]:px-2" data-testid="home">
      <header className="flex flex-col gap-1">
        <h1 data-testid="today-greeting">{greeting(staff.name, now)}</h1>
        <p className="text-sm text-text-muted">{longDate.format(now)}</p>
      </header>
      {/* No stand-in here: whether there is a notice, and how many buttons, is not known yet. */}
      <Suspense fallback={null}>
        <Top staff={staff} modules={modules} finance={finance} reads={reads} now={now} />
      </Suspense>
    </section>
  );
}

/** Home's reads, on their way. Null: not this person's to read. */
type Reads = {
  portal: ReturnType<typeof readPortal>;
  progress: ReturnType<typeof readProgress>;
  today: Read | null;
  hires: Promise<NewHires | null> | null;
  tasks: Promise<MyTasks> | null;
  rateDue: Promise<boolean>;
  others: ReturnType<typeof communicationRows> | null;
  receipts: ReturnType<typeof readReceiptsHome> | null;
};

/** Marks a read handled: it is awaited where it is drawn, which may be after it has failed. */
function started<T>(read: Promise<T>): Promise<T> {
  read.catch(() => {});
  return read;
}

/** The notice and the tiles, then everything under them. */
async function Top({ staff, modules, finance, reads, now }: { staff: StaffSession; modules: PortalModule[]; finance: boolean; reads: Reads; now: Date }) {
  const [{ links, notice }, progress] = await Promise.all([reads.portal, reads.progress]);
  const steps = stepsFor(modules, finance);
  const buttons = links.filter((l) => l.place === "button");
  const tiles = modules.length + buttons.length;
  return (
    <>
      {notice ? <Notice notice={notice} /> : null}
      <GettingStartedCard steps={steps} progress={progress} guides={links.some((l) => l.place === "guide")} />
      {tiles > 0 ? (
        // One tile alone keeps its own width; two or more share the row.
        <ul className={`m-0 grid list-none grid-cols-1 gap-3 p-0 min-[760px]:gap-4 ${tiles > 1 ? "min-[760px]:grid-cols-[repeat(auto-fit,minmax(260px,1fr))]" : "min-[760px]:grid-cols-[repeat(auto-fill,minmax(260px,1fr))]"}`} data-testid="home-modules">
          {modules.map((m) => (
            <Tile key={m.key} module={m} line={m.key === "hiring" ? <HiringLine staff={staff} read={reads.today!} /> : m.key === "onboarding" ? <OnboardingLine read={reads.hires!} /> : m.key === "receipts" ? "Receipts and mileage" : "What’s going out this week"} />
          ))}
          {buttons.map((l) => (
            <ButtonTile key={l.id} link={l} />
          ))}
        </ul>
      ) : null}
      {/* Someone without hiring often has nothing here, so no stand-in is drawn for them. */}
      <Suspense fallback={reads.today ? <HomeListSkeleton /> : null}>
        <Needs modules={modules} finance={finance} reads={reads} now={now} />
      </Suspense>
    </>
  );
}

/** "Needs you today", then everything under it. */
async function Needs({ modules, finance, reads, now }: { modules: PortalModule[]; finance: boolean; reads: Reads; now: Date }) {
  const [{ links, notice }, data, tasks, rateDue, others] = await Promise.all([reads.portal, reads.today, reads.tasks, reads.rateDue, reads.others ?? []]);
  // Rows that are not from the Today read, for someone with no part in hiring.
  const extra = rateDue || others.length > 0;
  let list: React.ReactNode = null;
  if (reads.today) {
    if (!data) list = <Refused />;
    else {
      const listed = extra || data.today.length + data.waiting.length + data.newByRole.length > 0;
      list = (
        <>
          <NeedsYou today={data.today} waiting={data.waiting} newByRole={data.newByRole} rateDue={rateDue} others={others} />
          {tasks ? <HomeTasks tasks={tasks} alone={false} beside headed={!listed} /> : null}
        </>
      );
    }
  } else if (tasks) {
    list = (
      <>
        {extra ? <NeedsYou today={[]} waiting={[]} newByRole={[]} rateDue={rateDue} others={others} /> : null}
        {/* With rows above, that list already mounts the saved message. */}
        <HomeTasks tasks={tasks} alone={modules.length === 0 && links.length === 0 && !notice && !extra} beside={others.length > 0} headed={!extra} />
      </>
    );
  } else if (extra) {
    list = <NeedsYou today={[]} waiting={[]} newByRole={[]} rateDue={rateDue} others={others} />;
  }
  return (
    <>
      {list}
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

async function readToday(staff: StaffSession, now: Date): Read {
  try {
    return await getToday(actorFromSession(staff), now);
  } catch (error) {
    if (isAccessRefused(error)) return null;
    throw error;
  }
}

async function readNewHires(staff: StaffSession, now: Date): Promise<NewHires | null> {
  try {
    return await listNewHires(actorFromSession(staff), now);
  } catch (error) {
    if (isAccessRefused(error)) return null;
    throw error;
  }
}

const TILE_ICON = { hiring: Users, onboarding: ClipboardCheck, receipts: Receipt, communications: Megaphone } as const;

function Tile({ module, line }: { module: PortalModule; line: React.ReactNode }) {
  const Icon = TILE_ICON[module.key];
  return (
    <li className="relative flex gap-4 max-[759px]:items-center rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card hover:bg-surface-subtle" data-testid="home-tile">
      {/* Stories 19.5 and 19.6: the module's own fill, on Home too. */}
      <span className="flex size-10 shrink-0 items-center justify-center rounded-(--radius)" style={{ backgroundColor: `var(--mod-${module.key}-fill)`, color: `var(--mod-${module.key}-on)` }} data-testid="home-tile-icon">
        <Icon size={20} />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        {/* The link covers the whole tile; its name is the module's, and the line below is read after it. */}
        <Link href={module.href} className="font-semibold text-text no-underline after:absolute after:inset-0 after:content-[''] hover:underline">
          {module.title}
        </Link>
        <div className="text-sm text-text-muted" data-testid="home-tile-line">
          {line}
        </div>
      </div>
    </li>
  );
}

/** Counts for those who manage hiring, a plain line for everyone else who takes part in it. */
function HiringLine({ staff, read }: { staff: StaffSession; read: Read }) {
  if (!can(staff.appRole, "candidate.manage")) return "Candidates and your interviews";
  return (
    <Suspense fallback={<span className="my-0.5 block h-4 w-40 animate-pulse rounded bg-surface-sunken" />}>
      <HiringCounts read={read} />
    </Suspense>
  );
}

/** The Today read's own roles and new applicants, so the limited-role rule holds here as it does there. */
async function HiringCounts({ read }: { read: Read }) {
  const data = await read;
  if (!data) return null;
  const open = data.roles.filter((r) => !r.onHold).length;
  const fresh = data.newByRole.reduce((n, r) => n + r.count, 0);
  return [open === 1 ? "1 open role" : `${open || "No"} open roles`, fresh === 0 ? null : fresh === 1 ? "1 new applicant" : `${fresh} new applicants`].filter(Boolean).join(" · ");
}

function OnboardingLine({ read }: { read: Promise<NewHires | null> }) {
  return (
    <Suspense fallback={<span className="my-0.5 block h-4 w-40 animate-pulse rounded bg-surface-sunken" />}>
      <OnboardingCounts read={read} />
    </Suspense>
  );
}

async function OnboardingCounts({ read }: { read: Promise<NewHires | null> }) {
  const data = await read;
  if (!data) return null;
  const people = data.current.length;
  if (people === 0) return "No new hires right now";
  return [people === 1 ? "1 new hire" : `${people} new hires`, data.late === 0 ? "nothing late" : data.late === 1 ? "1 task late" : `${data.late} tasks late`].join(" · ");
}
