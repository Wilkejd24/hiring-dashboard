"use client";

/**
 * Story 8: the profile's dialogs live in the header, so a card anywhere on the
 * page (the Notes card's Add note, the Details card's Edit) asks the header to
 * open one by name.
 */
export type ProfileDialog = "message" | "note" | "edit" | "hire" | "start-date" | "schedule-interview" | "message-after-all";

/** Story 8.1: "hire" may carry a reason prefilled from the vote that offered it. */
export type ProfileDialogRequest = { which: ProfileDialog; reason?: string };

const EVENT = "hiring:open-profile-dialog";

export function openProfileDialog(which: ProfileDialog, reason?: string) {
  window.dispatchEvent(new CustomEvent<ProfileDialogRequest>(EVENT, { detail: { which, reason } }));
}

export function onOpenProfileDialog(handler: (which: ProfileDialog, reason?: string) => void) {
  const listener = (e: Event) => {
    const { which, reason } = (e as CustomEvent<ProfileDialogRequest>).detail;
    handler(which, reason);
  };
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
