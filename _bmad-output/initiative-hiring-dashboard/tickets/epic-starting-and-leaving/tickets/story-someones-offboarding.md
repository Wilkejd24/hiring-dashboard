# Story 26.4: Someone's offboarding

Drawings: `1-the-page.jpg`, `2-the-last-day.jpg`, `3-starting-it.jpg`. **Migration: yes** (an offboarding and its steps, and when the steps were shown to the others, for 26.8). Risk: high (who may see it).

**Starting it**
- From the person's page in Settings, People: "Start offboarding". (26.5 adds the button on the module's first page.) Portal admins only.
- It asks who (every staff member but yourself), the last day ("It's today" or "A later day"), who runs it (you, unless changed; never the person leaving), and what they have.
- "What do they have?" is ticked from the record (26.3). Whatever is not on record is ticked too, and it says so: "Untick what they never had." Unticking saves "they don't" to the record.
- One offboarding at a time for a person. Starting copies the list, leaving out the steps for things they don't have. No one is told.

**The page**
- The head has the name, the last day, who runs it, how much is done, and "Turn off portal access": the press of 26.1, a quiet button before the last day and the main one on it.
- The five parts in order, drawn as onboarding's, with who, when, "Late" and "Today".
- Due days: "As soon as you know" is three days after starting, or the last day if that is sooner; collect and turn off are the last day; the week after is seven days later; the last is three months later. Steps in the first part that are for the last day (moving files) are due then.
- **Collect** is the record itself: ticking a thing says it is back and takes it off "What Robin has". A thing not on record says "Not on record. Ask Robin." with "They didn't have one".
- "Decide who takes over" can name who gets the email, and the email step then says that name.
- Staff portal ticks itself when access is off, however it was turned off, and unticks if it is turned back on.
- Whoever runs it ticks for the person leaving.
- A step can be edited, added, or marked "Not needed". No reason is asked, unlike onboarding, because a reason could say why someone left.
- The ... menu: "Change the last day" moves the days of steps still open; "Change who runs it"; "Robin is staying" ends it, keeps it under Finished, and asks no reason.
- Turning off access when someone who isn't an admin runs it: they see "Ask a Portal admin" instead of the button.

**Who can see it**
- Portal admins, and whoever runs it, for that person only. Anyone else gets the same answer as for an offboarding that doesn't exist.
- The person leaving never does, even as a Portal admin: not the page, a row, a number, or the log's lines about it. If they try to start one for themselves, they are not in the list. If whoever runs it stops being active, admins still have it.
- The log records ids only. A test covers each of these doors.

**Tests.** The doors above, each as an admin, as whoever runs it, as someone with `onboarding.manage` only, and as the person leaving. Starting with nothing on record. The last day moved over open and done steps. Two people starting one at once. Access turned off outside the page.
