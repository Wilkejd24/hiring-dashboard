CREATE TABLE "onboarding_good_to_know" (
	"id" integer PRIMARY KEY NOT NULL,
	"items" jsonb NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "onboarding_good_to_know_single" CHECK ("onboarding_good_to_know"."id" = 1),
	CONSTRAINT "onboarding_good_to_know_items" CHECK (jsonb_typeof("onboarding_good_to_know"."items") = 'array' and jsonb_array_length("onboarding_good_to_know"."items") <= 6)
);
--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "note_from_user_id" uuid;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "buddy_user_id" uuid;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "supervisor_user_id" uuid;--> statement-breakpoint
ALTER TABLE "onboarding_good_to_know" ADD CONSTRAINT "onboarding_good_to_know_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_note_from_user_id_user_id_fk" FOREIGN KEY ("note_from_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_buddy_user_id_user_id_fk" FOREIGN KEY ("buddy_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_supervisor_user_id_user_id_fk" FOREIGN KEY ("supervisor_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding" ADD CONSTRAINT "onboarding_note_length" CHECK ("onboarding"."note" is null or char_length("onboarding"."note") <= 600);