# Story 19.29: The portal asks before typed work is lost

The hiring manager, 2026-12-25, asked whether receipts, mileage and Communications, and the browser's or phone's own Back, should warn before unsaved work is lost: "Yes add the warning".

## Today
`useUnsavedGuard` (`app/(staff)/roles/ui.tsx`) asks on in-page links and on leaving the site; code that changes the page asks through `mayLeave()` (`app/(staff)/leaving.ts`). Only hiring forms use it. The browser's own Back and Forward between portal pages pass it everywhere.

## Requirements
1. Every staff form where someone types or chooses something that a page change would lose asks first: Receipts (a receipt's details, checking what was read, splits), Mileage (a trip, usual trips, places), Communications (Add, an item, a request and its answer, the design brief, deadlines). The same for Onboarding and Settings forms where they lose typed work. A form that saves as you go, or keeps the words, doesn't ask.
2. It asks only when something really differs from what was there. Typing and undoing it, opening and closing, values the portal filled in itself, a finished save and a form being sent never ask.
3. A sheet or dialog with typed work asks when it is closed by Escape, by its close button or by a press beside it, as well as by a page change. Its own Cancel button may close at once, as it does today.
4. Back and Forward, the browser's, the phone's and the back swipe, ask on every guarded form, the hiring ones included. On "no" the page, the address, the typed words, the scroll place and the history are as they were, and the next Back asks again. On "yes" it goes where Back would have gone, in one press. With nothing unsaved, Back is untouched: no extra history entries and no extra press.
5. One shared place holds this; no form builds its own. One question for each kind of form in plain words, in the style of today's ("Discard your unsaved note?"). Never two questions for one press.
6. Reload and closing the tab keep the browser's own question. "Reload" after a failed save doesn't ask, as today.
7. If a browser can't hold Back safely (say which was tried), losing nothing comes first: keep the words on the device through `kept-changes.tsx` and offer them again rather than trapping someone on a page. Receipt photos, applicant data and people's private details are never kept on the device.

## Checks
Browser specs for each module's main form, a dialog, and Back: no, no again, yes, and Back with nothing typed. Existing specs that leave a half-filled form are changed only where the question is right.
