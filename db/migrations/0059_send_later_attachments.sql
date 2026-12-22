CREATE TABLE "message_attachment" (
	"message_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"document_id" uuid,
	"company_file_id" uuid,
	"file_name" text NOT NULL,
	"media_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	CONSTRAINT "message_attachment_message_id_position_pk" PRIMARY KEY("message_id","position"),
	CONSTRAINT "message_attachment_one_source" CHECK (("message_attachment"."document_id" is null) <> ("message_attachment"."company_file_id" is null))
);
--> statement-breakpoint
ALTER TABLE "message" DROP CONSTRAINT "message_cancel_reason_allowed";--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "scheduled_for" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "held_reason" text;--> statement-breakpoint
ALTER TABLE "message_attachment" ADD CONSTRAINT "message_attachment_message_id_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."message"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_attachment" ADD CONSTRAINT "message_attachment_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_attachment" ADD CONSTRAINT "message_attachment_company_file_id_company_file_id_fk" FOREIGN KEY ("company_file_id") REFERENCES "public"."company_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_attachment_document_idx" ON "message_attachment" USING btree ("document_id") WHERE "message_attachment"."document_id" is not null;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_held_only_when_scheduled" CHECK ("message"."held_reason" is null or ("message"."status"::text = 'scheduled' and "message"."scheduled_for" is not null));--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_held_reason_allowed" CHECK ("message"."held_reason" is null or "message"."held_reason" in ('archived', 'no_decision', 'decision_changed', 'outcome_changed', 'already_told', 'address_changed', 'file_removed'));--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_cancel_reason_allowed" CHECK ("message"."cancel_reason" is null or "message"."cancel_reason" in ('sender', 'archived', 'no_decision', 'decision_changed', 'file_removed'));