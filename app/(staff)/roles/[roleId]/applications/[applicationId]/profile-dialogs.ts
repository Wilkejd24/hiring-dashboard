"use client";

/**
 * Story 8: the profile's dialogs live in the header, so a card anywhere on the
 * page (the Notes card's Add note, the Details card's Edit) asks the header to
 * open one by name.
 */
export type ProfileDialog = "message" | "note" | "edit";

const EVENT = "hiring:open-profile-dialog";

export function openProfileDialog(which: ProfileDialog) {
  window.dispatchEvent(new CustomEvent<ProfileDialog>(EVENT, { detail: which }));
}

export function onOpenProfileDialog(handler: (which: ProfileDialog) => void) {
  const listener = (e: Event) => handler((e as CustomEvent<ProfileDialog>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
