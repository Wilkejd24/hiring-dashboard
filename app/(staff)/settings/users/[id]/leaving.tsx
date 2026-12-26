import { Card } from "@/components/display/card";
import { Chip } from "@/components/display/chip";
import Link from "@/components/controls/link";
import { link } from "@/components/controls/styles";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getLeaving, getLeftReceipts, type Leaving, type Left } from "@/data/access/leaving";
import { getLeftTimeOff } from "@/data/access/time-off-setup";
import { errorFields } from "@/data/core/log";
import type { StaffSession } from "@/data/identity/session";
import { countWords, needsWords } from "@/data/receipts/hand-in-model";
import { formatMiles } from "@/data/receipts/mileage";
import { formatCents } from "@/data/receipts/money";
import { formatDayTime } from "@/components/formatting/format";
import { SavedMessage } from "@/components/display/saved-message";
import { tripTitle } from "../../../receipts/hand-in/words";
import { dayWords } from "../../../receipts/words";
import { financeInUse } from "@/components/menu/receipts-open";
import { HandInForButton, LeftReceiptRow, TurnOffLink } from "./leaving-forms";

/**
 * Story 19.9: "Before you're done", on the page of someone who has been deactivated. It is read apart from the rest of
 * the page, so that deactivating never waits for it or fails with it. The reads are all in data/access/leaving.
 */
export async function BeforeYoureDone({ staff, userId }: { staff: StaffSession; userId: string }) {
  const finance = await financeInUse();
  let left: Left | null;
  let leaving: Leaving | null;
  let timeOff: Awaited<ReturnType<typeof getLeftTimeOff>>;
  try {
    const actor = actorFromSession(staff);
    [left, leaving, timeOff] = await Promise.all([getLeftReceipts(actor, userId), getLeaving(actor, userId), getLeftTimeOff(actor, userId)]);
  } catch (error) {
    if (!isAccessRefused(error)) console.error("leaving list failed", errorFields(error));
    return (
      <Section>
        <p className="text-base">Couldn’t load this list. Reload the page.</p>
      </Section>
    );
  }
  // Reactivated meanwhile: there is nothing to show.
  if (!leaving) return null;
  const receipts = left && left.receipts + left.trips > 0 ? left : null;
  const links = leaving.links.length + leaving.hiddenLinks;
  const interviews = leaving.interviews.length + leaving.hiddenInterviews;
  if (!receipts && !links && !interviews && !leaving.calendar && !timeOff) {
    return (
      <Section>
        <p className="text-base" data-testid="leaving-nothing">
          Nothing left to do.
        </p>
      </Section>
    );
  }
  return (
    <Section>
      {receipts ? <NotHandedIn userId={userId} left={receipts} financeInUse={finance} /> : null}
      {links ? (
        <Card title="Committee links" data-testid="leaving-links" bodyClassName="p-0">
          <p className="px-5 py-3 text-sm text-text-muted max-[759px]:px-4">Others may be using these, so none is turned off by itself.</p>
          <ul className="divide-y divide-divider border-t border-divider">
            {leaving.links.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 max-[759px]:px-4">
                <Link href={`/roles/${l.roleId}`} className="min-w-0 flex-1 basis-40 text-text no-underline">
                  <span className="block text-base font-semibold [overflow-wrap:anywhere]">{l.label}</span>
                  <span className="block text-[13px] text-text-muted">{l.roleTitle}</span>
                </Link>
                <TurnOffLink id={l.id} label={l.label} role={l.roleTitle} />
              </li>
            ))}
          </ul>
          {leaving.hiddenLinks ? <Hidden count={leaving.hiddenLinks} what="link" /> : null}
        </Card>
      ) : null}
      {interviews ? (
        <Card title="Upcoming interviews" data-testid="leaving-interviews" bodyClassName="p-0">
          <ul className="divide-y divide-divider">
            {leaving.interviews.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 max-[759px]:px-4">
                <div className="min-w-0 flex-1 basis-40">
                  <span className="block text-base font-semibold [overflow-wrap:anywhere]">{i.candidate}</span>
                  <span className="block text-[13px] text-text-muted">
                    {i.roleTitle} · {i.startsAt ? formatDayTime(i.startsAt) : "No time picked yet"}
                  </span>
                </div>
                <Link href={`/roles/${i.roleId}/applications/${i.applicationId}`} className={`${link} inline-flex min-h-11 items-center text-sm`} aria-label={`Change the interview with ${i.candidate}`}>
                  Change
                </Link>
              </li>
            ))}
          </ul>
          {leaving.hiddenInterviews ? <Hidden count={leaving.hiddenInterviews} what="interview" /> : null}
        </Card>
      ) : null}
      {leaving.calendar ? (
        <Card title="Google Calendar" data-testid="leaving-calendar">
          <p className="text-base">They connected the hiring calendar, and new interviews still go on it.</p>
          <Link href="/settings/calendar" className={`${link} inline-flex min-h-11 items-center text-base`}>
            Calendar settings
          </Link>
        </Card>
      ) : null}
      {timeOff ? (
        <Card title="Time off" data-testid="leaving-time-off">
          {timeOff.waiting ? <p className="text-base">{timeOff.waiting === 1 ? "A request of theirs was" : `${timeOff.waiting} requests of theirs were`} still waiting. Nobody needs to answer now.</p> : null}
          {timeOff.approver ? (
            <>
              <p className="text-base">They were the one who answers requests. Choose someone else.</p>
              <Link href="/settings/time-off" className={`${link} inline-flex min-h-11 items-center text-base`}>
                Time off settings
              </Link>
            </>
          ) : null}
        </Card>
      ) : null}
    </Section>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4" aria-labelledby="leaving-heading">
      <h2 id="leaving-heading">Before you’re done</h2>
      {children}
      <SavedMessage />
    </section>
  );
}

const Hidden = ({ count, what }: { count: number; what: string }) => (
  <p className="border-t border-divider px-5 py-3 text-sm text-text-muted max-[759px]:px-4">
    {count} more {count === 1 ? what : `${what}s`} on roles you can’t see.
  </p>
);

export function NotHandedIn({ userId, left, financeInUse = true }: { userId: string; left: Left; financeInUse?: boolean }) {
  const { ready, needs, detail } = left;
  const waiting = needsWords(needs);
  return (
    <Card title="Not handed in" data-testid="leaving-receipts" bodyClassName="p-0">
      <div className="flex flex-col gap-3 px-5 py-4 max-[759px]:px-4">
        <p className="text-base font-semibold tabular-nums" data-testid="leaving-total">
          {countWords(left)} · {formatCents(left.totalCents)}
        </p>
        {ready.count ? (
          <>
            <p className="text-sm text-text-muted">
              {ready.count === left.receipts + left.trips ? "All ready" : `${ready.count} ready (${formatCents(ready.totalCents)})`}. {financeInUse ? "It goes to Finance" : "It’s handed in"} in their name, marked as handed in by you.
            </p>
            <HandInForButton userId={userId} count={ready.count} totalCents={ready.totalCents} financeInUse={financeInUse} />
          </>
        ) : null}
        {waiting ? (
          <p className="text-sm">
            Can’t be handed in yet: {waiting}.{detail || !financeInUse ? "" : " Someone with finance access can fill in what’s missing."}
          </p>
        ) : null}
      </div>
      {detail ? (
        <ul className="divide-y divide-divider border-t border-divider">
          {detail.receipts.map((r) => (
            <LeftReceiptRow key={r.id} userId={userId} receipt={r} accounts={detail.accounts.map(({ id, year, number, name }) => ({ id, year, number, name }))} />
          ))}
          {detail.trips.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 max-[759px]:px-4">
              <div className="min-w-0 flex-1 basis-40">
                <span className="block text-base font-semibold [overflow-wrap:anywhere]">{tripTitle(t)}</span>
                <span className="block text-[13px] text-text-muted">
                  Trip · {dayWords(t.date)} · {formatMiles(t.totalMiles)} mi{t.roundTrip ? " round trip" : ""}
                </span>
                {t.note ? <span className="block text-[13px]">Sent back: {t.note}</span> : null}
              </div>
              {t.rate === null ? (
                <>
                  <Chip variant="warning">No rate for its date</Chip>
                  <Link href="/settings/receipts" className={`${link} inline-flex min-h-11 items-center text-sm`}>
                    Add the rate
                  </Link>
                </>
              ) : (
                <span className="text-base font-semibold tabular-nums">{formatCents(Math.round((t.totalMiles * t.rate) / 10000))}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
