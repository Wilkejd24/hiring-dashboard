import { redirect } from "next/navigation";
import { Suspense } from "react";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { listMyInterviewAsks } from "@/src/access/interview-answers";
import { InterviewAsksCard } from "./needs-you/interview-asks-card";
import { listInterviewAlerts } from "@/src/access/interview-alerts";
import { listMyMentions } from "@/src/access/mentions";
import { listMyScorecardAsks } from "@/src/access/scorecards";
import { listInterviewsThisWeek, listNeedsYou } from "@/src/access/needs-you";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { CHURCH_TIME_ZONE } from "./format";
import { Refused } from "./refused";
import { NeedsYouHome } from "./needs-you/needs-you-home";
import { ListPageSkeleton } from "./skeletons";
import type { StaffSession } from "@/src/identity/session";

export const dynamic = "force-dynamic";

/**
 * Story 7.6 (E07-REQ-76): anyone who can manage candidates lands on Needs you;
 * every other staff user goes to the Roles list.
 */
export default async function StaffHome() {
  const staff = await requireStaffSession();
  if (!can(staff.appRole, "candidate.manage")) {
    // Story 15.3: an interviewer with a time to answer gets that list here; otherwise the Roles list, as before.
    const asks = can(staff.appRole, "candidate.view") ? await listMyInterviewAsks(actorFromSession(staff)) : [];
    if (asks.length === 0) redirect("/roles");
    return (
      <section className="flex flex-col gap-5">
        <h1>Needs you</h1>
        <InterviewAsksCard asks={asks} />
      </section>
    );
  }
  // The redirect above is decided before anything streams (a real 307); the list then streams in behind a skeleton.
  return (
    <Suspense fallback={<ListPageSkeleton label="Loading Needs you" />}>
      <NeedsYouScreen staff={staff} />
    </Suspense>
  );
}

/** E10-REQ-0301: "Good morning, <first name>" by the hour in church time. */
function greeting(name: string, now: Date = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, hour: "numeric", hourCycle: "h23" }).format(now));
  const part = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const first = name.trim().split(/\s+/)[0];
  return first ? `Good ${part}, ${first}` : `Good ${part}`;
}

async function NeedsYouScreen({ staff }: { staff: StaffSession }) {
  let screen;
  let interviews;
  let alerts;
  let mentions;
  let asks;
  let scorecards;
  const now = new Date();
  try {
    const actor = actorFromSession(staff);
    [screen, interviews, alerts, mentions, asks, scorecards] = await Promise.all([listNeedsYou(actor), listInterviewsThisWeek(actor, now), listInterviewAlerts(actor), listMyMentions(actor), listMyInterviewAsks(actor, now), listMyScorecardAsks(actor, now)]);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const candidates = screen.groups.reduce((n, g) => n + g.needCount, 0);
  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <p className="text-sm font-semibold text-accent-soft-text" data-testid="needs-you-greeting">
          {greeting(staff.name)}
        </p>
        <h1>Needs you</h1>
        {candidates > 0 ? (
          <p className="text-sm text-text-muted" data-testid="needs-you-summary">
            {candidates} {candidates === 1 ? "candidate" : "candidates"} across {screen.groups.length} {screen.groups.length === 1 ? "role" : "roles"}
          </p>
        ) : null}
      </header>
      <InterviewAsksCard asks={asks} />
      <NeedsYouHome screen={screen} interviews={interviews} alerts={alerts} mentions={mentions} scorecards={scorecards} now={now} />
    </section>
  );
}
