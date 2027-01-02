import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Callout } from "@/components/display/callout";
import { Chip } from "@/components/display/chip";
import Link from "@/components/controls/link";
import { button, link } from "@/components/controls/styles";
import { getRequest } from "@/data/access/communications-answers";
import { WEEKDAY_NAMES, addDays, longDay, monthDay, shortDay, weekdayOf } from "@/data/communications/days";
import { REQUEST_STATUS_WORDS } from "@/data/communications/model";
import { JOB_KINDS, JOB_NAMES } from "@/data/communications/request";
import { meetTimes, whenWords } from "@/data/communications/request-words";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { load } from "../../load";
import { AnswerForm } from "../answer-form";
import { AddJob } from "../add-job";
import { AttachmentLists } from "../attach/attachment-lists";
import { CheckDraft, DesignCard } from "../design-card";
import { JobItem } from "../job-row";
import { STATUS_CHIP } from "../status";
import { AnswerBack, Seen, Settle, SomethingChanged } from "../talk";
import { Told } from "../told";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Request · Communications" };

const card = "rounded-(--radius-lg) border border-border bg-surface shadow-card";

/** Story 22.6: one request. Whoever handles requests answers it here; the asker sees the answer and where it goes. */
export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await load((actor) => getRequest(actor, id));
  if (!found) return <Refused />;
  const view = found.data;
  if (!view) notFound();
  const { answers, today, mine, canManage, status } = view;
  const when = view.date ? [longDay(view.date), answers.time].filter(Boolean).join(", ") : whenWords(null, answers);
  const late = view.answerBy < today;
  const by = late ? `Answer was due ${shortDay(view.answerBy)}` : view.answerBy === today ? "Answer today" : view.answerBy <= addDays(today, 6) ? `Answer by ${WEEKDAY_NAMES[weekdayOf(view.answerBy)]}` : `Answer by ${shortDay(view.answerBy)}`;
  const design = view.design;
  const wide = design?.work != null;
  const answered = status === "planned" || status === "removed" || status === "declined";
  // With the work once answered; until then, under what was asked, where whoever answers reads.
  const lists = <AttachmentLists requestId={view.id} items={view.attachments} canAttach={view.canAttach} design={answers.needs.includes("design") || design !== null} print={answers.needs.includes("print")} />;

  return (
    <section className={`mx-auto flex w-full flex-col gap-5 ${wide ? "max-w-[1100px]" : "max-w-[820px]"}`}>
      {view.unseen ? <Seen id={view.id} stamp={view.stamp} /> : null}
      <Link href={view.open ? "/communications/requests" : "/"} className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-accent">
        ‹ {view.open ? "Requests" : "Home"}
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="break-words">{view.what}</h1>
          <p className="m-0 break-words text-sm text-text-muted">{[when, answers.place, mine ? "You asked" : `${view.asker} asked`].filter(Boolean).join(" · ")}</p>
          {view.audience ? <p className="m-0 break-words text-sm text-text-muted">For {view.audience}</p> : null}
        </div>
        {canManage && status === "sent" ? <Chip variant="warning">{by}</Chip> : answered && view.asked && canManage && !mine ? <Chip>Waiting for {view.asker}</Chip> : answered ? null : <Chip variant={STATUS_CHIP[status]}>{canManage && status === "asked" && !mine ? `Waiting for ${view.asker}` : REQUEST_STATUS_WORDS[status]}</Chip>}
      </header>

      {/* Story 22.16: when they could meet stands at the top until the request is answered. */}
      {!answered && meetTimes(answers) ? (
        <Callout tone="info" title="Talk it over first">
          {mine ? "You" : view.asker} could meet: {meetTimes(answers)}
        </Callout>
      ) : null}

      {/* The design stands beside the rest on a wide screen, and after what is being made on a narrow one. */}
      <div className={wide ? "grid items-start gap-5 min-[1100px]:grid-cols-[minmax(0,1fr)_400px] min-[1100px]:grid-rows-[auto_1fr]" : "contents"}>
      <div className="flex min-w-0 flex-col gap-5">
      {status === "sent" && mine && !canManage ? (
        <p className="m-0 text-sm">
          You’ll have an answer by {longDay(view.answerBy)}, here and on your Home page.
        </p>
      ) : null}
      {(status === "sent" || status === "asked") && mine ? (
        <Link href={`/communications/requests/${view.id}/edit`} className={`${button({ variant: "secondary" })} self-start`}>
          Change it
        </Link>
      ) : null}

      {answered ? (
        <div className={`${card} flex flex-col gap-1 px-4 py-3`} data-testid="the-answer">
          <p className="m-0 text-sm">
            <Chip variant={STATUS_CHIP[status]}>{REQUEST_STATUS_WORDS[status]}</Chip>
            {view.answeredBy ? <span className="text-text-muted"> from {view.answeredBy}</span> : null}
          </p>
          {view.reply ? <p className="m-0 whitespace-pre-wrap break-words text-sm">{view.reply}</p> : null}
          {status === "removed" ? <p className="m-0 text-sm">It was on the plan and has since been removed.</p> : null}
        </div>
      ) : null}

      {/* Whoever works on the design has it on the card instead. */}
      {design?.draftLink && mine && !wide && design.askerChecks ? <CheckDraft key={design.version} design={design} /> : null}

      {view.places.length > 0 ? (
        <section aria-labelledby="goes" className={card} data-testid="where-it-goes">
          <h2 id="goes" className="m-0 px-4 pt-3 text-base">
            Where it goes
          </h2>
          <ul className="m-0 mt-2 list-none divide-y divide-divider border-t border-divider p-0">
            {view.places.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-x-3 px-4 py-2.5 text-sm">
                <span className="font-semibold">{p.name}</span>
                <span className="text-text-muted">{p.days.length === 1 ? monthDay(p.days[0]!) : p.days.length > 1 ? `${monthDay(p.days[0]!)} to ${monthDay(p.days.at(-1)!)}` : ""}</span>
              </li>
            ))}
          </ul>
          <Link href={`/communications/${view.itemId}`} className={`${link} inline-flex min-h-11 items-center px-4 text-sm`}>
            See it on the plan
          </Link>
        </section>
      ) : null}

      {view.jobs.length > 0 ? (
        <section aria-labelledby="made" className={card} data-testid="being-made">
          <h2 id="made" className="m-0 px-4 pt-3 text-base">
            Being made
          </h2>
          <ul className="m-0 mt-2 list-none divide-y divide-divider border-t border-divider p-0">
            {view.jobs.map((j) => (
              <JobItem key={j.id} job={j} name={JOB_NAMES[j.kind]} today={today} canChange={canManage || j.ownerId === view.me} canRemove={canManage} showOwner />
            ))}
          </ul>
        </section>
      ) : null}

      {canManage && status === "planned" ? <AddJob view={view} kinds={JOB_KINDS.filter((k) => !view.jobs.some((j) => j.kind === k) && (k !== "event" || answers.needs.includes("event")))} /> : null}

      {answered ? lists : null}

      {view.changed && canManage ? <Callout tone="warning" title={`${view.asker} wrote back`}>If a date or a place changed, the plan has not moved. Change it yourself, and check what has already gone out.</Callout> : null}
      {view.changed && mine && !canManage ? <Callout tone="info" title="Communications has what you wrote">The dates above stay until they have looked at it.</Callout> : null}
      {view.notes.length > 0 ? (
        <section aria-labelledby="notes" className="flex flex-col gap-2" data-testid="notes">
          <h2 id="notes" className="m-0 text-base">
            Questions and answers
          </h2>
          <ul className={`${card} m-0 list-none divide-y divide-divider p-0`}>
            {view.notes.map((n) => (
              <li key={n.id} className="px-4 py-3 text-sm">
                <p className="m-0 text-[13px] text-text-muted">
                  {n.mine ? "You" : n.by}, {monthDay(n.day)}
                </p>
                <p className="m-0 whitespace-pre-wrap break-words">{n.body}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {view.asked && mine && status !== "declined" ? <AnswerBack id={view.id} stamp={view.stamp} /> : null}
      {view.changed && canManage ? <Settle id={view.id} stamp={view.stamp} asker={view.asker} /> : null}

      {status === "planned" && mine && !view.changed && !view.asked ? <SomethingChanged id={view.id} stamp={view.stamp} /> : null}

      </div>
      {wide ? <div className="min-w-0 min-[1100px]:col-start-2 min-[1100px]:row-span-2 min-[1100px]:row-start-1"><DesignCard key={design!.version} design={design!} asker={view.asker} mine={mine} /></div> : null}
      <div className="flex min-w-0 flex-col gap-5">
      <Told answers={answers} note={view.note} />
      {answered ? null : lists}
      {view.answering ? <AnswerForm key={view.stamp} view={view} /> : null}
      </div>
      </div>
      <SavedMessage />
    </section>
  );
}
