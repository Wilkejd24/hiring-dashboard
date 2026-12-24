import { Megaphone } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { listUnseenAnswers, listWaitingRequests } from "@/src/access/communication-requests";
import { REQUEST_STATUS_WORDS } from "@/src/communications/model";
import { can } from "@/src/identity/permissions";
import type { StaffSession } from "@/src/identity/session";
import { moduleAccent } from "../module-colors";

const ANSWERS = 3;

/**
 * Story 22.3: the module's rows in Home's "Needs you": requests waiting, for those who answer them, and answers the
 * signed-in person has not seen. Call it only while the module is open to them. A refusal since then draws nothing.
 */
export async function communicationRows(staff: StaffSession): Promise<React.ReactElement[]> {
  const actor = actorFromSession(staff);
  try {
    const [waiting, unseen] = await Promise.all([can(staff, "communications.manage") ? listWaitingRequests(actor) : null, listUnseenAnswers(actor)]);
    const count = waiting?.requests.length ?? 0;
    return [
      ...(count > 0
        ? [<Row key="waiting" title={count === 1 ? "1 request waiting" : `${count} requests waiting`} line="Communications" href="/communications" action="Review" of="requests waiting" />]
        : []),
      ...unseen.slice(0, ANSWERS).map((r) => (
        <Row key={r.id} title={`${REQUEST_STATUS_WORDS[r.status]}: ${r.what}`} line="Your request · Communications" href="/communications/requests" action="See" of={`the answer about ${r.what}`} />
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
