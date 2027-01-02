import Link from "@/components/controls/link";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { listDecisionRecipients, ROLE_NOT_ENDED, type DecisionBatchScreen } from "@/data/access/messages";
import { ROLE_NOT_FOUND } from "@/data/access/roles";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { NotAvailable } from "../role-header";
import { DecisionBatch } from "./decision-batch";

export const dynamic = "force-dynamic";

/**
 * Send decision messages (story 5.4, E05-UJ-4, E05-REQ-34..39): one decision
 * template, edited once, sent to every application in the role that still
 * needs a decision message, each listed with a tick. `message.send` only: an
 * interviewer is refused and the refusal recorded (E05-REQ-40).
 */
export default async function DecisionMessagesPage({ params }: { params: Promise<{ roleId: string }> }) {
  const { roleId } = await params;
  const staff = await requireStaffSession();
  let screen: DecisionBatchScreen | "not_ended" | null;
  try {
    screen = await listDecisionRecipients(actorFromSession(staff), roleId);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!screen) return <NotAvailable message={ROLE_NOT_FOUND} />;
  if (screen === "not_ended") {
    return (
      <section className="flex flex-col gap-4" data-testid="role-not-ended">
        <h1 className="text-3xl">Send decision messages</h1>
        <p className="text-sm">{ROLE_NOT_ENDED}</p>
        <p>
          <Link href={`/roles/${roleId}`} className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
            Back to the role
          </Link>
        </p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <p className="eyebrow">
        <Link href="/roles" className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
          Roles
        </Link>{" "}
        ›{" "}
        <Link href={`/roles/${screen.role.id}`} className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
          {screen.role.title}
        </Link>
      </p>
      <h1 className="text-3xl">Send decision messages</h1>
      <DecisionBatch
        roleId={screen.role.id}
        roleTitle={screen.role.title}
        senderName={screen.senderName}
        templates={screen.templates}
        byChoice={screen.byChoice}
        recipients={screen.recipients.map((r) => ({
          applicationId: r.applicationId,
          personName: r.personName,
          hasEmail: r.hasEmail,
          outcome: r.outcome,
          unconfirmed: r.unconfirmed,
        }))}
      />
    </section>
  );
}
