CREATE TABLE "portal_link" (
	"id" uuid PRIMARY KEY NOT NULL,
	"place" text NOT NULL,
	"name" text NOT NULL,
	"line" text,
	"url" text NOT NULL,
	"icon" text NOT NULL,
	"position" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portal_link_place_allowed" CHECK ("portal_link"."place" in ('button', 'guide', 'tool')),
	CONSTRAINT "portal_link_url_https" CHECK ("portal_link"."url" like 'https://%')
);
--> statement-breakpoint
CREATE TABLE "portal_notice" (
	"id" integer PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"line" text,
	"last_day" date,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portal_notice_single" CHECK ("portal_notice"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "portal_link" ADD CONSTRAINT "portal_link_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_link" ADD CONSTRAINT "portal_link_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_notice" ADD CONSTRAINT "portal_notice_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;