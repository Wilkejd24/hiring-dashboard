-- Story 3.4 follow-up (hiring manager, 2026-12-15): a vote recorded on a Hired application is marked
-- "entered after the hire". Expand only: a new column with a constant default; the old code ignores it.
ALTER TABLE "application_vote" ADD COLUMN "entered_after_hire" boolean DEFAULT false NOT NULL;
