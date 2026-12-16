CREATE TABLE "job_board_post" (
	"id" uuid PRIMARY KEY NOT NULL,
	"role_id" uuid NOT NULL,
	"board_key" text NOT NULL,
	"board_name" text,
	"board_url" text,
	"posted_on" date NOT NULL,
	"ends_on" date,
	"taken_down_on" date,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_board_post_ends_after_posted" CHECK ("job_board_post"."ends_on" is null or "job_board_post"."ends_on" >= "job_board_post"."posted_on"),
	CONSTRAINT "job_board_post_name_when_other" CHECK (("job_board_post"."board_key" = 'other') = ("job_board_post"."board_name" is not null)),
	CONSTRAINT "job_board_post_url_only_other" CHECK ("job_board_post"."board_url" is null or "job_board_post"."board_key" = 'other'),
	CONSTRAINT "job_board_post_name_length" CHECK ("job_board_post"."board_name" is null or char_length("job_board_post"."board_name") between 1 and 80),
	CONSTRAINT "job_board_post_url_length" CHECK ("job_board_post"."board_url" is null or char_length("job_board_post"."board_url") between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "job_board_post" ADD CONSTRAINT "job_board_post_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_board_post" ADD CONSTRAINT "job_board_post_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "job_board_post_role_id_idx" ON "job_board_post" USING btree ("role_id");--> statement-breakpoint
CREATE UNIQUE INDEX "job_board_post_role_board_unique" ON "job_board_post" USING btree ("role_id","board_key") WHERE "job_board_post"."board_key" <> 'other' and "job_board_post"."taken_down_on" is null;