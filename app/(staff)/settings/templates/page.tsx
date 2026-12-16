import { actorFromSession, isAccessRefused } from "@/src/access";
import { getWelcomeTemplateNotices, listAllTemplates, type TemplateItem } from "@/src/access/messages";
import { messageKindLabel } from "@/src/comms/model";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../refused";
import { SavedMessage } from "../../roles/ui";
import { LIST_HEADING_IDS } from "./ids";
import { EditTemplateButton, NewTemplateButton, RetireButton } from "./template-form";

export const dynamic = "force-dynamic";

/**
 * Story 5.2 (E05-UJ-2, E05-REQ-18..23): the shared message templates, active
 * then retired, with New template, Edit, Retire and Restore. `message.send`
 * only (hiring managers and admins); anyone else sees Not allowed and the
 * refusal is recorded.
 */
export default async function TemplatesPage() {
  const actor = actorFromSession(await requireStaffSession());
  let templates: TemplateItem[];
  let notices: string[];
  try {
    templates = await listAllTemplates(actor);
    notices = await getWelcomeTemplateNotices(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const active = templates.filter((t) => !t.retiredAt);
  const retired = templates.filter((t) => t.retiredAt);

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl">Message templates</h1>
          <p className="text-base">The starting text for messages to candidates. Changing a template never changes a message already sent.</p>
        </div>
        <NewTemplateButton />
      </div>

      {notices.length > 0 ? (
        <div role="alert" className="flex flex-col gap-1 rounded-md border border-clay bg-porcelain px-4 py-3 text-base" data-testid="welcome-template-notice">
          <b>New hire emails can&apos;t go out</b>
          {notices.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      ) : null}
      <TemplateList title="Active" headingId={LIST_HEADING_IDS.active} testId="active-templates" templates={active} empty="No active templates. Send message offers none until one is added or restored." />
      {retired.length > 0 ? (
        <TemplateList title="Retired" headingId={LIST_HEADING_IDS.retired} testId="retired-templates" templates={retired} note="Not offered when sending. Restore one to offer it again." />
      ) : null}
      <SavedMessage />
    </section>
  );
}

function TemplateList({
  title,
  headingId,
  testId,
  templates,
  empty,
  note,
}: {
  title: string;
  headingId: string;
  testId: string;
  templates: TemplateItem[];
  empty?: string;
  note?: string;
}) {
  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      <h2 id={headingId} tabIndex={-1} className="text-xl">
        {title}
      </h2>
      {note ? <p className="text-sm text-[#6d6a66]">{note}</p> : null}
      {templates.length === 0 ? (
        <p className="text-base">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-alabaster rounded-md border border-alabaster bg-white">
          {templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3" data-testid="template-row">
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="break-words text-base" data-testid="template-name">
                    {t.name}
                  </b>
                  <span className="inline-block whitespace-nowrap rounded-full border border-alabaster bg-porcelain px-2 py-0.5 text-xs font-semibold text-espresso">
                    {messageKindLabel(t.kind)}
                  </span>
                </div>
                <p className="break-words text-sm">
                  <span className="text-[13px] font-semibold text-espresso">Subject</span> {t.subject}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <EditTemplateButton template={{ id: t.id, name: t.name, kind: t.kind, subject: t.subject, body: t.body, updatedAt: t.updatedAt.toISOString() }} />
                <RetireButton template={{ id: t.id, name: t.name, updatedAt: t.updatedAt.toISOString() }} retired={t.retiredAt !== null} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
