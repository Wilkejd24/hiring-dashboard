import { actorFromSession, isAccessRefused } from "@/data/access";
import { Chip } from "@/components/display/chip";
import { EmptyState } from "@/components/display/empty-state";
import { Inbox } from "@/components/icons/icons";
import { listAutomaticEmails } from "@/data/access/automatic-emails";
import { getWelcomeTemplateNotices, listAllTemplates, type TemplateItem } from "@/data/access/messages";
import { AutomaticEmailRow } from "./automatic-emails";
import { messageKindLabel } from "@/data/comms/model";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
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
  let automatic: Awaited<ReturnType<typeof listAutomaticEmails>>;
  try {
    templates = await listAllTemplates(actor);
    notices = await getWelcomeTemplateNotices(actor);
    automatic = await listAutomaticEmails(actor);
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
          <h2 className="m-0">Message templates</h2>
          <p className="text-base">The starting text for messages to candidates. Changing a template never changes a message already sent.</p>
        </div>
        <NewTemplateButton />
      </div>

      {notices.length > 0 ? (
        <div role="alert" className="flex flex-col gap-1 rounded-(--radius-lg) border border-border bg-warning-bg px-4 py-3 text-base text-warning-text" data-testid="welcome-template-notice">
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
      <div className="flex flex-col gap-3" data-testid="automatic-emails">
        <h3 className="m-0">Automatic emails</h3>
        <p className="text-sm text-text-muted">
          The emails the dashboard sends to candidates on its own. Edit the wording; Reset to default puts the original text back. A change applies to the next email sent, never to one already sent. The Welcome and Welcome reminder emails are the templates above.
        </p>
        <ul className="flex flex-col divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface shadow-card">
          {automatic.map((a) => (
            <AutomaticEmailRow key={a.key} row={{ key: a.key, subject: a.subject, body: a.body, custom: a.custom }} />
          ))}
        </ul>
      </div>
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
      <h3 id={headingId} tabIndex={-1} className="m-0">
        {title}
      </h3>
      {note ? <p className="text-sm text-text-muted">{note}</p> : null}
      {templates.length === 0 ? (
        <div className="rounded-(--radius-lg) border border-border bg-surface shadow-card">
          <EmptyState icon={<Inbox size={20} />} title={empty} />
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface shadow-card">
          {templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3" data-testid="template-row">
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="break-words text-base" data-testid="template-name">
                    {t.name}
                  </b>
                  <Chip>{messageKindLabel(t.kind)}</Chip>
                </div>
                <p className="break-words text-sm">
                  <span className="text-[13px] font-semibold text-text-muted">Subject</span> {t.subject}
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
