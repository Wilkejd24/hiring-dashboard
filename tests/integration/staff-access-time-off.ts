/** What staff-access.test.ts expects of time off (epic 24). */

export const TIME_OFF_PAGES = {
  // One's own time off; not there until an admin has set it up (time-off.test.ts).
  "app/(staff)/time-off/page.tsx": "closed",
  "app/(staff)/settings/time-off/page.tsx": "refused",
} as const;

const DAY = { first: "2027-02-01", last: "2027-02-01", part: "all", note: "" };

export const timeOffActions = ({ X, AT, staffId, otherId }: { X: () => string; AT: () => string; staffId: () => string; otherId: () => string }) => ({
  // Everyone's, once an admin has set it up; here it is not (time-off.test.ts).
  "app/(staff)/time-off/actions.ts": {
    openAskAction: () => [],
    askForTimeOffAction: () => [DAY],
    changeAskedAction: () => [X(), AT(), DAY],
    takeBackAskedAction: () => [X(), AT()],
    answerTimeOffAction: () => [X(), AT(), { yes: true }],
    undoYesAction: () => [X(), AT()],
    markTimeOffSeenAction: () => [X(), AT()],
    markCancelSeenAction: () => [X()],
  },
  "app/(staff)/time-off/change-actions.ts": {
    changeYesAction: () => [X(), AT(), DAY],
    cancelTimeOffAction: () => [X(), AT()],
    openAddAction: () => [],
    addTimeOffAction: () => [otherId(), DAY],
    correctAddedAction: () => [X(), AT(), DAY],
    removeAddedAction: () => [X(), AT()],
  },
  "app/(staff)/settings/time-off/actions.ts": { saveTimeOffSetupAction: () => [{ approverId: staffId(), backupId: otherId() }] },
});
