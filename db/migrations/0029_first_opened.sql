ALTER TABLE "application" ADD COLUMN "first_opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "first_opened_by" uuid;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_first_opened_by_user_id_fk" FOREIGN KEY ("first_opened_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Applications that exist today were already in staff's hands: mark them opened (by nobody in particular) so only new ones show "Not opened".
UPDATE "application" SET "first_opened_at" = "created_at" WHERE "first_opened_at" IS NULL;
