ALTER TABLE "candidate_step" ALTER COLUMN "sent_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "step_submission" ADD COLUMN "added_by" uuid;--> statement-breakpoint
ALTER TABLE "step_submission" ADD COLUMN "document_id" uuid;--> statement-breakpoint
ALTER TABLE "step_submission" ADD CONSTRAINT "step_submission_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_submission" ADD CONSTRAINT "step_submission_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "step_submission_document_idx" ON "step_submission" USING btree ("document_id") WHERE "step_submission"."document_id" is not null;--> statement-breakpoint
ALTER TABLE "candidate_step" ADD CONSTRAINT "candidate_step_sent_at_until_completed" CHECK ("candidate_step"."sent_at" is not null or "candidate_step"."status" = 'completed');