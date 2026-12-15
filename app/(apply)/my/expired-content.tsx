import { LinkAgainForm } from "./link-again-form";

/**
 * E04-REQ-18, 19: what `/my/expired` shows, and `/my` without a working
 * link: the link doesn't work, and "Email me my link again". Says nothing
 * about why, so it reveals nothing about any application.
 */
export function ExpiredContent() {
  return (
    <section className="flex flex-col gap-4" data-testid="link-expired">
      <h1 className="text-3xl">Your application</h1>
      <p className="rounded-lg border border-alabaster bg-white p-5">
        This link doesn&apos;t work any more. Links stop working when a newer one is sent, or 30 days after an application closes.
      </p>
      <section className="rounded-lg border border-alabaster bg-white p-5" aria-labelledby="link-again-title">
        <h2 id="link-again-title" className="text-xl">
          Get a new link
        </h2>
        <p className="mt-2">Enter the email address you applied with. We&apos;ll email a new link for each open application.</p>
        <LinkAgainForm />
      </section>
    </section>
  );
}
