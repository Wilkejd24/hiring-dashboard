import type { Metadata } from "next";
import { Callout } from "@/app/ui/callout";
import { Card } from "@/app/ui/card";
import { Chip } from "@/app/ui/chip";
import { EmptyState } from "@/app/ui/empty-state";
import { Check, Megaphone } from "@/app/ui/icons";
import { SegmentedControl } from "@/app/ui/segmented-control";
import type { UserActor } from "@/src/access";
import { listAllJobs, listDoneThisMonth, listMyJobs, type OpenJob } from "@/src/access/communication-answers";
import { listMyRequests, listUnseenAnswers, listWaitingRequests, type MyRequestRow } from "@/src/access/communication-requests";
import { getToDo } from "@/src/access/communications";
import { monthDay } from "@/src/communications/days";
import { isAway, nextToDo } from "@/src/communications/next";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../refused";
import { SavedMessage } from "../../roles/ui";
import { load, one } from "../load";
import { AskButton } from "./ask-button";
import { DesignChip } from "./design-chip";
import { MyList } from "./my-list";
import { NextList } from "./next-list";
import { List, Row } from "./rows";
import { WaitingList } from "./waiting-list";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Requests · Communications" };

const VIEWS = ["everything", "jobs", "asked"] as const;
type View = (typeof VIEWS)[number];

/** Story 22.8: one list. Whoever handles requests sees everything asked for and still to do; anyone else, their own. */
export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ show?: string | string[]; sent?: string | string[]; saved?: string | string[] }> }) {
  const query = await searchParams;
  const handles = can(await requireStaffSession(), "communications.manage");
  const view: View = handles ? (VIEWS.find((v) => v === one(query.show)) ?? "everything") : "asked";
  // An answer opens where one's own requests are.
  const found = await load(async (actor) => (view === "asked" ? { own: await listMyRequests(actor), making: handles ? null : await listMyJobs(actor) } : { work: await workOf(actor), news: (await listUnseenAnswers(actor)).length }));
  if (!found) return <Refused />;
  const { own, making, work, news } = { own: null, making: null, work: null, news: 0, ...found.data };

  return (
    <section className={`mx-auto flex w-full flex-col gap-5 ${handles ? "max-w-[860px]" : "max-w-[640px]"}`}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1>{handles ? "Requests" : "My requests"}</h1>
          {work ? <p className="m-0 text-sm font-semibold text-text-muted">{work.late === 0 ? "Nothing is late" : work.late === 1 ? "1 thing is late" : `${work.late} things are late`}</p> : null}
        </div>
        {handles || own!.length > 0 ? (
          <div className="flex max-[759px]:w-full">
            <AskButton />
          </div>
        ) : null}
      </header>
      {handles ? (
        <div>
          <SegmentedControl
            block
            label="Show"
            selected={view}
            segments={[
              { key: "everything", label: "Everything", href: "/communications/requests" },
              { key: "jobs", label: "My jobs", href: "/communications/requests?show=jobs" },
              { key: "asked", label: news > 0 ? <Asks news={news} /> : "I asked for", href: "/communications/requests?show=asked" },
            ]}
          />
        </div>
      ) : null}

      {one(query.sent) === "1" ? (
        <Callout tone="success" title="Sent" role="status">
          You’ll see the answer here and on your Home page.
        </Callout>
      ) : one(query.saved) === "1" ? (
        <Callout tone="success" title="Saved" role="status" />
      ) : null}

      {work ? <Work work={work} mine={view === "jobs"} /> : null}
      {/* Story 22.6: what someone was given to make, such as a sign-up. */}
      {making ? (
        <>
          <NextList title="Yours to make" rows={nextToDo([], making.jobs, making.today)} today={making.today} showOwner={false} />
          <WithDesign jobs={making.jobs.filter(isAway)} />
        </>
      ) : null}
      {own ? <Asked requests={own} /> : null}
      <SavedMessage />
    </section>
  );
}

async function workOf(actor: UserActor) {
  const [plan, jobs, waiting, done] = await Promise.all([getToDo(actor), listAllJobs(actor), listWaitingRequests(actor), listDoneThisMonth(actor)]);
  return { today: plan.today, me: plan.me, late: plan.late, places: plan.places, jobs: jobs.jobs, waiting: waiting.requests, done };
}

function Work({ work, mine }: { work: Awaited<ReturnType<typeof workOf>>; mine: boolean }) {
  const { today } = work;
  const has = (x: { ownerId: string }) => !mine || x.ownerId === work.me;
  const next = nextToDo(work.places.filter(has), work.jobs.filter(has), today);
  const away = work.jobs.filter((j) => has(j) && isAway(j));
  if (mine) {
    return (
      <>
        <NextList title="Next to do" rows={next} today={today} showOwner={false} empty="Nothing of yours is waiting." />
        <WithDesign jobs={away} />
      </>
    );
  }
  const ours = work.waiting.filter((r) => r.turn !== "asker");
  const nothing = work.waiting.length + next.length + away.length === 0;
  return (
    <>
      {nothing ? (
        <Card>
          <EmptyState icon={<Check size={24} />} title="Everything is done" hint="New requests, and anything on the plan that is not ready yet, show here." />
        </Card>
      ) : null}
      <WaitingList title="Needs an answer" today={today} requests={ours} />
      <NextList title="Next to do" rows={next} today={today} showOwner />
      <WithDesign jobs={away} showOwner />
      <WaitingList title="Waiting for the person who asked" today={today} requests={work.waiting.filter((r) => r.turn === "asker")} />
      {work.done.length > 0 ? (
        <List title="Done this month" testId="done-this-month">
          {work.done.map((j) => (
            <Row key={j.id} testId="done-row" href={`/communications/requests/${j.requestId}`} title={j.what} line={`${j.name} · ${monthDay(j.doneOn)}`} owner={j.owner}>
              <Chip variant="success">Done</Chip>
            </Row>
          ))}
        </List>
      ) : null}
    </>
  );
}

function WithDesign({ jobs, showOwner = false }: { jobs: OpenJob[]; showOwner?: boolean }) {
  if (jobs.length === 0) return null;
  return (
    <List title="With the design team" testId="with-design">
      {jobs.map((j) => (
        <Row key={j.id} testId="design-row" href={`/communications/requests/${j.requestId}`} title={j.what} line={[`Sent ${monthDay(j.step!.sentOn!)}`, j.step!.facts === "right" ? "the facts are right" : ""].filter(Boolean).join(" · ")} owner={showOwner ? j.owner : undefined}>
          <DesignChip step={j.step!} />
        </Row>
      ))}
    </List>
  );
}

function Asked({ requests }: { requests: MyRequestRow[] }) {
  if (requests.length > 0) return <MyList requests={requests} />;
  return (
    <Card>
      <EmptyState icon={<Megaphone size={24} />} title="You haven’t asked for anything yet" hint="One form for telling people, a design, a sign-up or a video. It asks only about what you need." action={<AskButton />} />
    </Card>
  );
}

/** Part of the number in the menu: an answer to one's own request is read under this button. */
function Asks({ news }: { news: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      I asked for
      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs text-on-accent">
        {news}
        <span className="sr-only"> new</span>
      </span>
    </span>
  );
}
