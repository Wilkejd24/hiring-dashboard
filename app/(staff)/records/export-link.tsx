import { secondaryButton } from "../roles/ui";

/**
 * Story 6.8 (E06-REQ-16): "Download record (ZIP)". A plain link without
 * `download`: the route answers the ZIP as an attachment, so the browser
 * downloads it in place, while a refusal or an ended session shows as a page
 * instead of being saved as a file.
 */
export function ExportCandidateLink({ personId }: { personId: string }) {
  return (
    <a
      href={`/records/export/candidates/${personId}`}
      className={`${secondaryButton} inline-block hover:bg-alabaster`}
      data-testid="export-candidate"
    >
      Download record (ZIP)
    </a>
  );
}
