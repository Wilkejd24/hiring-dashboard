"use client";

import { textButton } from "@/components/controls/styles";
import { openProfileDialog } from "@/components/candidate/profile-dialogs";

/** The Details card's Edit: asks the header (story 8) to open Edit details. */
export function DetailsEditButton() {
  return (
    <button type="button" className={textButton} onClick={() => openProfileDialog("edit")}>
      Edit
    </button>
  );
}

/** The no-email warning's "Add email address": opens Edit details in place. */
export function AddEmailButton() {
  return (
    <button type="button" className="font-semibold underline underline-offset-4" onClick={() => openProfileDialog("edit")}>
      Add email address
    </button>
  );
}
