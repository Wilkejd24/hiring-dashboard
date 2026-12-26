// The "Details" card of the Application tab: how to reach the person and where they came from.

import { Card } from "@/components/display/card";
import type { ApplicationProfile } from "@/data/access/candidates";
import { formatPhone } from "@/data/core/phone";
import { AddressLines } from "./address-lines";
import { DetailsEditButton } from "./details-edit-button";

export function DetailsCard({ app, manages }: { app: ApplicationProfile; manages: boolean }) {
  return (
    <Card title="Details" data-testid="details-card" actions={manages && !app.archived ? <DetailsEditButton /> : null}>
      <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-base">
        <dt className="text-sm text-text-muted">Email</dt>
        <dd data-testid="details-email">{app.person.email ?? <span className="text-text-muted">None</span>}</dd>
        <dt className="text-sm text-text-muted">Phone</dt>
        <dd data-testid="details-phone">
          <PhoneLines person={app.person.phone} given={app.contactPhone} />
        </dd>
        <dt className="text-sm text-text-muted">Address</dt>
        <dd className="break-words" data-testid="details-address">
          {app.address
            ? <AddressLines lines={app.address} />
            : <span className="text-text-muted">None</span>}
        </dd>
        <dt className="text-sm text-text-muted">Source</dt>
        <dd>{app.source ?? <span className="text-text-muted">None</span>}</dd>
      </dl>
    </Card>
  );
}

/** Story 15.1: the person's phone, and the one given on this application when it differs (the public form never changes the person). */
function PhoneLines({ person, given }: { person: string | null; given: string | null }) {
  const shown = person ?? given;
  if (!shown) return <span className="text-text-muted">None</span>;
  return (
    <>
      <span className="block">{formatPhone(shown)}</span>
      {person && given && given !== person ? (
        <span className="block text-sm text-text-muted" data-testid="phone-on-application">
          On this application: {formatPhone(given)}
        </span>
      ) : null}
    </>
  );
}
