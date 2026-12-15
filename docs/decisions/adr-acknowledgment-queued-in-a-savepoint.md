# The acknowledgment is queued in a savepoint; the application always saves

**Context.** Every public application gets an acknowledgment email (E04-REQ-15, OKR-1). It is queued through Epic 5's comms inside the intake transaction. A failure to queue it could roll back the applicant's whole application.

**Decision.** The app queues the acknowledgment inside a savepoint of the intake transaction. If queuing fails, the savepoint rolls back the link and the message, the application still saves, and the app records `acknowledgment.queue_failed` (ids and error kind only) and a `message_failed` history entry, so staff see the miss on the profile. A failed send after commit shows as a Failed message on Epic 5's Messages card.

**Why.** Story 4.5 (plan Intent and review #2; commit `bfba9d2`): an applicant must never lose an application because an email could not be prepared, and a missed acknowledgment must still be visible to staff. Governs E04-REQ-15, E04-REQ-16 and OKR-1.
