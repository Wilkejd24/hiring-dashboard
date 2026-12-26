"use client";

// What the "Remove this document?" dialog says and does.

import { useState } from "react";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, textButton } from "@/components/controls/styles";
import { removeDocumentAction } from "./document-actions";
import type { CardDocument } from "./documents-card";
import { FORBIDDEN } from "@/components/files/send-file";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

export function RemoveDocumentForm({
  doc,
  applicantFirstName,
  onCancel,
  onRemoved,
}: {
  doc: CardDocument;
  applicantFirstName: string;
  onCancel: () => void;
  onRemoved: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <p className="text-base">
        It disappears from {applicantFirstName}&apos;s profile and the document count. The church keeps a copy for its records (an admin can erase
        it), and the history shows the removal.
      </p>
      {error ? (
        <div className="mt-3">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={textButton} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className={primaryButton}
          disabled={pending}
          onClick={async () => {
            setPending(true);
            setError(null);
            const result = await removeDocumentAction(doc.id).catch(() => null);
            setPending(false);
            if (result?.ok) onRemoved();
            else setError(result?.error.code === "forbidden" ? FORBIDDEN : (result?.error.message ?? COULD_NOT_SAVE));
          }}
        >
          {pending ? "Remove…" : "Remove"}
        </button>
      </div>
    </div>
  );
}
