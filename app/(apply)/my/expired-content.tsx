import { ClearDrafts } from "./clear-drafts";
import { LinkAgainForm } from "./link-again-form";

/** Text for a browser with no link at all (`/my` with no cookie). */
export const NO_LINK_TEXT = "Open the link we emailed you, or ask for it again below.";
/** Text for a link that no longer works (`/my/expired`). */
export const EXPIRED_LINK_TEXT = "This link doesn't work any more. Links stop working when a newer one is opened, or 30 days after an application closes.";

/**
 * E04-REQ-18, 19: what `/my/expired` shows (a refused link), and `/my` with
 * no link at all, each with "Email me my link again". Says nothing about any
 * application. Removes every questionnaire draft on this device (also the
 * end of the `/my/forget` flow, which lands on `/my/expired`).
 */
export function ExpiredContent({ reason }: { reason: "none" | "refused" }) {
  return (
    <section className="flex flex-col gap-4" data-testid={reason === "none" ? "no-link" : "link-expired"}>
      <ClearDrafts />
      <h1 className="text-3xl">Your application</h1>
      <p className="rounded-(--radius-lg) border border-border bg-surface p-5" data-testid="link-state-text">
        {reason === "none" ? NO_LINK_TEXT : EXPIRED_LINK_TEXT}
      </p>
      <section className="rounded-(--radius-lg) border border-border bg-surface p-5" aria-labelledby="link-again-title">
        <h2 id="link-again-title" className="text-xl">
          Get a new link
        </h2>
        <p className="mt-2">Enter the email address you applied with. We&apos;ll email a new link for each open application.</p>
        <LinkAgainForm />
      </section>
    </section>
  );
}
