CREATE TABLE "note" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"author_user_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('english', "body")) STORED
);
--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "closed_by" uuid;--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "close_out_reason" text;--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "close_out_declined_count" integer;--> statement-breakpoint
ALTER TABLE "note" ADD CONSTRAINT "note_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note" ADD CONSTRAINT "note_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "note_application_id_idx" ON "note" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "note_search_idx" ON "note" USING gin ("search");--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_closed_by_user_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;