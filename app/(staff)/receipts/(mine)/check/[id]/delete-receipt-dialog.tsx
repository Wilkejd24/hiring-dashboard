/** The question before a receipt is deleted from its own page. */

import { useRouter } from "next/navigation";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, secondaryButton } from "@/components/controls/styles";
import type { useSave } from "../../../../settings/receipts/use-save";
import { deleteReceiptAction } from "./actions";

export function DeleteReceiptDialog({ id, open, onClose, correcting, remove }: { id: string; open: boolean; onClose: () => void; correcting: boolean; remove: ReturnType<typeof useSave> }) {
  const router = useRouter();
  return (
    <Dialog open={open} onClose={onClose} title="Delete this receipt?" testId="delete-receipt-dialog">
      <p className="text-sm">
        The receipt and its files are removed. This can’t be undone.
        {correcting ? " It also leaves what you handed in; a PDF already made or emailed doesn’t change." : ""}
      </p>
      {remove.error ? <ErrorBox>{remove.error.message}</ErrorBox> : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onClose}>
          Keep it
        </button>
        <button type="button" className={primaryButton} disabled={remove.pending} onClick={() => remove.save(() => deleteReceiptAction(id), "Receipt deleted", () => router.push("/receipts"))}>
          Delete
        </button>
      </div>
    </Dialog>
  );
}
