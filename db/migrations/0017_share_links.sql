-- Story 3.3 (AD-24, AD-28, T18): share links, their picks and viewers. Adds only
-- (README "Expand first"). The (id, role_id) unique key on application comes
-- first, moved by hand: share_link_application's composite foreign key needs it.
-- intake_attempt_kind_allowed is replaced to allow kinds 'share_link_miss', 'share_link_name'
-- and 'share_link_open'
-- (AD-28 as amended 2026-12-15); the running Worker never writes them.
ALTER TABLE "application" ADD CONSTRAINT "application_id_role_unique" UNIQUE("id","role_id");--> statement-breakpoint
CREATE TABLE "share_link" (
	"id" uuid PRIMARY KEY NOT NULL,
	"role_id" uuid NOT NULL,
	"label" text NOT NULL,
	"token_hash" "bytea" NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"revoke_reason" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_link_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "share_link_id_role_unique" UNIQUE("id","role_id"),
	CONSTRAINT "share_link_token_hash_length" CHECK (octet_length("share_link"."token_hash") = 32),
	CONSTRAINT "share_link_label_length" CHECK (char_length("share_link"."label") between 1 and 60),
	CONSTRAINT "share_link_revoked_with_reason" CHECK (("share_link"."revoked_at" is null) = ("share_link"."revoke_reason" is null)),
	CONSTRAINT "share_link_revoke_reason_allowed" CHECK ("share_link"."revoke_reason" is null or "share_link"."revoke_reason" in ('revoked', 'role_ended'))
);
--> statement-breakpoint
CREATE TABLE "share_link_application" (
	"share_link_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_link_application_pk" PRIMARY KEY("share_link_id","application_id")
);
--> statement-breakpoint
CREATE TABLE "share_link_viewer" (
	"id" uuid PRIMARY KEY NOT NULL,
	"share_link_id" uuid NOT NULL,
	"name" text NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_link_viewer_name_length" CHECK (char_length("share_link_viewer"."name") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "intake_attempt" DROP CONSTRAINT "intake_attempt_kind_allowed";--> statement-breakpoint
ALTER TABLE "share_link" ADD CONSTRAINT "share_link_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_link" ADD CONSTRAINT "share_link_revoked_by_user_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_link" ADD CONSTRAINT "share_link_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_link_application" ADD CONSTRAINT "share_link_application_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_link_application" ADD CONSTRAINT "share_link_application_link_role_fk" FOREIGN KEY ("share_link_id","role_id") REFERENCES "public"."share_link"("id","role_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_link_application" ADD CONSTRAINT "share_link_application_application_role_fk" FOREIGN KEY ("application_id","role_id") REFERENCES "public"."application"("id","role_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_link_viewer" ADD CONSTRAINT "share_link_viewer_share_link_id_share_link_id_fk" FOREIGN KEY ("share_link_id") REFERENCES "public"."share_link"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "share_link_role_id_idx" ON "share_link" USING btree ("role_id");--> statement-breakpoint
CREATE INDEX "share_link_application_application_id_idx" ON "share_link_application" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "share_link_viewer_share_link_id_idx" ON "share_link_viewer" USING btree ("share_link_id");--> statement-breakpoint
ALTER TABLE "intake_attempt" ADD CONSTRAINT "intake_attempt_kind_allowed" CHECK ("intake_attempt"."kind" in ('apply', 'link_again', 'refused', 'share_link_miss', 'share_link_name', 'share_link_open'));