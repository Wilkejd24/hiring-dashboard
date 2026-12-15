-- Story 5.5, message-rule hardening (E05-REQ-42, 47..49). Expand only.
-- A logged contact counts as told only for a decision made at or before it was marked as the
-- decision (`decision_marked_at`); existing decision contacts were marked when they were logged.
-- The check lets the code before this migration keep logging decisions while it deploys (they count
-- from `created_at`). `contact_corrected`: the history kind for a corrected date or decision tick (D12).
ALTER TYPE "public"."application_history_kind" ADD VALUE 'contact_corrected';--> statement-breakpoint
ALTER TABLE "logged_contact" ADD COLUMN "decision_marked_at" timestamp with time zone;--> statement-breakpoint
UPDATE "logged_contact" SET "decision_marked_at" = "created_at" WHERE "is_decision";--> statement-breakpoint
ALTER TABLE "logged_contact" ADD CONSTRAINT "logged_contact_decision_marked" CHECK ("logged_contact"."decision_marked_at" is null or "logged_contact"."is_decision");
