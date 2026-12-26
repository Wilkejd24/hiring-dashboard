import { secondaryButton } from "@/components/controls/styles";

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
      className={`${secondaryButton} inline-block hover:bg-surface-sunken`}
      data-testid="export-candidate"
    >
      Download record (ZIP)
    </a>
  );
}

/** Story 6.9 (E06-REQ-18): "Download everything (ZIP)", for admins (`record.export_all`). */
export function ExportSystemLink() {
  return (
    <a href="/records/export/system" className={`${secondaryButton} inline-block hover:bg-surface-sunken`} data-testid="export-system">
      Download everything (ZIP)
    </a>
  );
}
