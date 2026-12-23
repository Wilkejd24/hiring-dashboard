CREATE TABLE "role_posts" (
	"role_id" uuid PRIMARY KEY NOT NULL,
	"written" jsonb,
	"written_hash" text,
	"written_at" timestamp with time zone,
	"written_by" uuid,
	"edits" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"edited_at" timestamp with time zone,
	"edited_by" uuid,
	"claimed_at" timestamp with time zone,
	"claimed_hash" text,
	"failed_at" timestamp with time zone,
	"failed_hash" text,
	"runs_on" date,
	"runs" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "role_posts" ADD CONSTRAINT "role_posts_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_posts" ADD CONSTRAINT "role_posts_written_by_user_id_fk" FOREIGN KEY ("written_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_posts" ADD CONSTRAINT "role_posts_edited_by_user_id_fk" FOREIGN KEY ("edited_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;