ALTER TABLE "receipt_hand_in" ADD COLUMN "emailed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "receipt_person" ADD COLUMN "report_emails" text[];--> statement-breakpoint
ALTER TABLE "receipt_settings" ADD COLUMN "report_emails" text[];--> statement-breakpoint
ALTER TABLE "receipt_person" ADD CONSTRAINT "receipt_person_report_emails_count" CHECK (cardinality("receipt_person"."report_emails") between 1 and 5);--> statement-breakpoint
ALTER TABLE "receipt_settings" ADD CONSTRAINT "receipt_settings_report_emails_count" CHECK (cardinality("receipt_settings"."report_emails") between 1 and 5);