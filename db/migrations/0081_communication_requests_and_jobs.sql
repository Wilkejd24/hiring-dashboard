CREATE TABLE "communication_job" (
	"id" uuid PRIMARY KEY NOT NULL,
	"request_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"owner_id" uuid NOT NULL,
	"due_on" date,
	"done_on" date,
	"link" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "communication_job_one" UNIQUE("request_id","kind"),
	CONSTRAINT "communication_job_kind_allowed" CHECK ("communication_job"."kind" in ('design', 'signup', 'video', 'other'))
);
--> statement-breakpoint
CREATE TABLE "communication_request_note" (
	"id" uuid PRIMARY KEY NOT NULL,
	"request_id" uuid NOT NULL,
	"by_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "communication_request" ADD COLUMN "answers" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "communication_request" ADD COLUMN "waiting_on" text;--> statement-breakpoint
ALTER TABLE "communication_job" ADD CONSTRAINT "communication_job_request_id_communication_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."communication_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_job" ADD CONSTRAINT "communication_job_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_request_note" ADD CONSTRAINT "communication_request_note_request_id_communication_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."communication_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_request_note" ADD CONSTRAINT "communication_request_note_by_id_user_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "communication_job_owner_idx" ON "communication_job" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "communication_request_note_request_idx" ON "communication_request_note" USING btree ("request_id");--> statement-breakpoint
ALTER TABLE "communication_request" ADD CONSTRAINT "communication_request_waiting_on_allowed" CHECK ("communication_request"."waiting_on" in ('asker', 'us'));--> statement-breakpoint
-- Things are no longer promoted on the website or in Church Center, and nothing is printed here. Settings can turn a place on again.
UPDATE "communication_place" SET "in_use" = false WHERE "id" IN ('01940000-0000-7000-8000-000000007807', '01940000-0000-7000-8000-000000007808', '01940000-0000-7000-8000-000000007809');