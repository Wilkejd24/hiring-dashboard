ALTER TYPE "public"."message_status" ADD VALUE 'scheduled';--> statement-breakpoint
ALTER TYPE "public"."message_status" ADD VALUE 'cancelled';--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "send_after" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "cancelled_by" uuid;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_cancelled_by_user_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_send_after_idx" ON "message" USING btree ("send_after") WHERE "message"."send_after" is not null;--> statement-breakpoint
CREATE INDEX "message_batch_idx" ON "message" USING btree ("batch_id") WHERE "message"."batch_id" is not null;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_send_after_when_scheduled" CHECK (("message"."status"::text = 'scheduled') = ("message"."send_after" is not null));--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_cancel_when_cancelled" CHECK (("message"."status"::text = 'cancelled') = ("message"."cancel_reason" is not null));--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_cancel_reason_allowed" CHECK ("message"."cancel_reason" is null or "message"."cancel_reason" in ('sender', 'archived', 'no_decision', 'decision_changed'));