import { Suspense } from "react";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getToday, type TodayData } from "@/src/access/today";
import Link from "@/app/ui/link";
import { Users } from "@/app/ui/icons";
import { can } from "@/src/identity/permissions";
import { requireStaffSession, type StaffSession } from "@/src/identity/session";
import { greeting, longDate } from "../greeting";
import { modulesFor, type PortalModule } from "../modules";
import { Refused } from "../refused";
import { HomeListSkeleton } from "../skeletons";
import { NeedsYou } from "../today/needs-you-list";

export const dynamic = "force-dynamic";

/** What the one Today read gave; `null` when it was refused (a demotion since the request began). */
type Read = Promise<TodayData | null>;

/**
 * Story 19.2: the staff portal home. The greeting and tiles show at once and "Needs you today" streams in. It is the
 * Today read, made once and shared by the tile and the list; someone with no module causes no read at all.
 */
export default async function Home() {
  const staff = await requireStaffSession();
  const now = new Date();
  const modules = modulesFor(staff.appRole);
  const read = modules.some((m) => m.key === "hiring") ? readToday(staff, now) : null;
  return (
    <section className="flex flex-col gap-7 min-[760px]:px-2" data-testid="home">
      <header className="flex flex-col gap-1">
        <h1 data-testid="today-greeting">{greeting(staff.name, now)}</h1>
        <p className="text-sm text-text-muted">{longDate.format(now)}</p>
      </header>
      {modules.length > 0 ? (
        <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 min-[760px]:grid-cols-[repeat(auto-fill,minmax(260px,1fr))] min-[760px]:gap-4" data-testid="home-modules">
          {modules.map((m) => (
            <Tile key={m.key} module={m} line={<HiringLine staff={staff} read={read!} />} />
          ))}
        </ul>
      ) : (
        <p className="m-0 text-base">Nothing needs you right now.</p>
      )}
      {read ? (
        <Suspense fallback={<HomeListSkeleton />}>
          <List read={read} />
        </Suspense>
      ) : null}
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

function Tile({ module, line }: { module: PortalModule; line: React.ReactNode }) {
  return (
    <li className="relative flex gap-4 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card hover:bg-surface-subtle" data-testid="home-tile">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-(--radius) bg-accent text-white">
        <Users size={20} />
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

async function List({ read }: { read: Read }) {
  const data = await read;
  return data ? <NeedsYou today={data.today} waiting={data.waiting} newByRole={data.newByRole} /> : <Refused />;
}
