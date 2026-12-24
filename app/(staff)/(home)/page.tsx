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
import { ReceiptsHome, ReceiptsHomeSkeleton } from "../receipts/home-card";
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
 * Story 19.2: the staff portal home. The greeting and tiles show at once and "Needs you today" streams in. It is the
 * Today read, made once and shared by the tile and the list; someone with no module causes no hiring read at all.
 * Story 19.3: the notice and links, read once, for everyone signed in. A section with nothing in it is not drawn.
 * Story 20.2: the Onboarding tile's counts are the New hires list's own read.
 * Story 20.3: someone who does not manage hiring sees the tasks given to them; for a manager they are in Today.
 * Story 20.4: that includes an interviewer, whose tasks join their own "Needs you today" under one heading.
 * Story 19.10: "Getting started", until it is hidden or done.
 * Story 22.3: requests waiting and unseen answers are rows of the same list.
 */
export default async function Home() {
  const staff = await requireStaffSession();
  const now = new Date();
  const modules = modulesFor(staff, ...(await Promise.all([receiptsOpenTo(), communicationsOpenTo()])));
  // Story 21.10: already read, with who Receipts is open to.
  const finance = await financeInUse();
  const read = modules.some((m) => m.key === "hiring") ? readToday(staff, now) : null;
  // Awaited by the tile and the list further down; marked handled here so a failed portal read below is the one reported.
  read?.catch(() => {});
  const hires = modules.some((m) => m.key === "onboarding") ? readNewHires(staff, now) : null;
  hires?.catch(() => {});
  const [{ links, notice }, tasks, rateDue, others, progress] = await Promise.all([
    readPortal(actorFromSession(staff), now),
    can(staff.appRole, "candidate.manage") ? null : listMyTasks(actorFromSession(staff), now),
    // Story 21.1: for those who set up receipts, once the module is open to everyone.
    isRateCheckDue(actorFromSession(staff), now),
    modules.some((m) => m.key === "communications") ? communicationRows(staff) : [],
    readProgress(actorFromSession(staff)),
  ]);
  // Rows that are not from the Today read, for someone with no part in hiring.
  const extra = rateDue || others.length > 0;
  const steps = stepsFor(modules, finance);
  const buttons = links.filter((l) => l.place === "button");
  const tiles = modules.length + buttons.length;
  return (
    <section className="flex flex-col gap-7 min-[760px]:px-2" data-testid="home">
      <header className="flex flex-col gap-1">
        <h1 data-testid="today-greeting">{greeting(staff.name, now)}</h1>
        <p className="text-sm text-text-muted">{longDate.format(now)}</p>
      </header>
      {notice ? <Notice notice={notice} /> : null}
      <GettingStartedCard steps={steps} progress={progress} guides={links.some((l) => l.place === "guide")} />
      {tiles > 0 ? (
        // One tile alone keeps its own width; two or more share the row.
        <ul className={`m-0 grid list-none grid-cols-1 gap-3 p-0 min-[760px]:gap-4 ${tiles > 1 ? "min-[760px]:grid-cols-[repeat(auto-fit,minmax(260px,1fr))]" : "min-[760px]:grid-cols-[repeat(auto-fill,minmax(260px,1fr))]"}`} data-testid="home-modules">
          {modules.map((m) => (
            <Tile key={m.key} module={m} line={m.key === "hiring" ? <HiringLine staff={staff} read={read!} /> : m.key === "onboarding" ? <OnboardingLine read={hires!} /> : m.key === "receipts" ? "Receipts and mileage" : "What’s going out this week"} />
          ))}
          {buttons.map((l) => (
            <ButtonTile key={l.id} link={l} />
          ))}
        </ul>
      ) : null}
      {read ? (
        <Suspense fallback={<HomeListSkeleton />}>
          <List read={read} tasks={tasks} rateDue={rateDue} others={others} />
        </Suspense>
      ) : tasks ? (
        <>
          {extra ? <NeedsYou today={[]} waiting={[]} newByRole={[]} rateDue={rateDue} others={others} /> : null}
          {/* With rows above, that list already mounts the saved message. */}
          <HomeTasks tasks={tasks} alone={modules.length === 0 && links.length === 0 && !notice && !extra} beside={others.length > 0} headed={!extra} />
        </>
      ) : extra ? (
        <NeedsYou today={[]} waiting={[]} newByRole={[]} rateDue={rateDue} others={others} />
      ) : null}
      {/* Story 19.6: under "Needs you today", above Guides. */}
      {modules.some((m) => m.key === "receipts") ? (
        <Suspense fallback={<ReceiptsHomeSkeleton />}>
          <ReceiptsHome staff={staff} now={now} financeInUse={finance} />
        </Suspense>
      ) : null}
      <Resources links={links} />
    </section>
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

async function List({ read, tasks, rateDue, others }: { read: Read; tasks: MyTasks | null; rateDue: boolean; others: React.ReactElement[] }) {
  const data = await read;
  if (!data) return <Refused />;
  const listed = rateDue || others.length > 0 || data.today.length + data.waiting.length + data.newByRole.length > 0;
  return (
    <>
      <NeedsYou today={data.today} waiting={data.waiting} newByRole={data.newByRole} rateDue={rateDue} others={others} />
      {tasks ? <HomeTasks tasks={tasks} alone={false} beside headed={!listed} /> : null}
    </>
  );
}
