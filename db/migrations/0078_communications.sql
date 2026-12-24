CREATE TABLE "communication_design" (
	"id" uuid PRIMARY KEY NOT NULL,
	"item_id" uuid NOT NULL,
	"state" text DEFAULT 'to_send' NOT NULL,
	"sent_on" date,
	"first_draft_on" date,
	"final_on" date,
	"brief" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "communication_design_state_allowed" CHECK ("communication_design"."state" in ('to_send', 'with_design', 'draft_back', 'approved'))
);
--> statement-breakpoint
CREATE TABLE "communication_item" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"audience" text DEFAULT '' NOT NULL,
	"level" smallint NOT NULL,
	"event_date" date,
	"event_time" text,
	"ongoing_start" date,
	"ongoing_weeks" smallint,
	"notes" text DEFAULT '' NOT NULL,
	"owner_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"dated_on" date NOT NULL,
	"planning_center_event_id" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "communication_item_planning_center_event" UNIQUE("planning_center_event_id"),
	CONSTRAINT "communication_item_level_range" CHECK ("communication_item"."level" between 1 and 5),
	CONSTRAINT "communication_item_when" CHECK (("communication_item"."event_date" is not null and "communication_item"."ongoing_start" is null and "communication_item"."ongoing_weeks" is null) or ("communication_item"."event_date" is null and "communication_item"."ongoing_start" is not null and "communication_item"."ongoing_weeks" between 1 and 52))
);
--> statement-breakpoint
CREATE TABLE "communication_item_date" (
	"id" uuid PRIMARY KEY NOT NULL,
	"item_place_id" uuid NOT NULL,
	"day" date NOT NULL,
	"by_hand" boolean DEFAULT false NOT NULL,
	CONSTRAINT "communication_item_date_one" UNIQUE("item_place_id","day")
);
--> statement-breakpoint
CREATE TABLE "communication_item_place" (
	"id" uuid PRIMARY KEY NOT NULL,
	"item_id" uuid NOT NULL,
	"place_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"state" text DEFAULT 'to_do' NOT NULL,
	"detail" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "communication_item_place_one" UNIQUE("item_id","place_id"),
	CONSTRAINT "communication_item_place_state_allowed" CHECK ("communication_item_place"."state" in ('to_do', 'ready'))
);
--> statement-breakpoint
CREATE TABLE "communication_level" (
	"place_id" uuid NOT NULL,
	"level" smallint NOT NULL,
	"weeks" smallint NOT NULL,
	CONSTRAINT "communication_level_one" UNIQUE("place_id","level"),
	CONSTRAINT "communication_level_range" CHECK ("communication_level"."level" between 1 and 5),
	CONSTRAINT "communication_level_weeks_range" CHECK ("communication_level"."weeks" between 1 and 52)
);
--> statement-breakpoint
CREATE TABLE "communication_place" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"column_name" text NOT NULL,
	"icon" text NOT NULL,
	"weekday" smallint,
	"spots" integer,
	"position" integer NOT NULL,
	"in_use" boolean DEFAULT true NOT NULL,
	"first_only" boolean DEFAULT false NOT NULL,
	"instead_of" uuid,
	CONSTRAINT "communication_place_weekday_range" CHECK ("communication_place"."weekday" is null or "communication_place"."weekday" between 0 and 6),
	CONSTRAINT "communication_place_spots_positive" CHECK ("communication_place"."spots" is null or "communication_place"."spots" > 0)
);
--> statement-breakpoint
CREATE TABLE "communication_request" (
	"id" uuid PRIMARY KEY NOT NULL,
	"requested_by" uuid NOT NULL,
	"what" text NOT NULL,
	"audience" text DEFAULT '' NOT NULL,
	"on_date" date,
	"details" text DEFAULT '' NOT NULL,
	"state" text DEFAULT 'new' NOT NULL,
	"reply" text DEFAULT '' NOT NULL,
	"item_id" uuid,
	"handled_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "communication_request_state_allowed" CHECK ("communication_request"."state" in ('new', 'accepted', 'declined'))
);
--> statement-breakpoint
CREATE TABLE "communication_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"open_to" text DEFAULT 'nobody' NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "communication_settings_one_row" CHECK ("communication_settings"."id" = 1),
	CONSTRAINT "communication_settings_open_to_allowed" CHECK ("communication_settings"."open_to" in ('nobody', 'admins', 'everyone'))
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "communications_access" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "communication_design" ADD CONSTRAINT "communication_design_item_id_communication_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."communication_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_design" ADD CONSTRAINT "communication_design_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_item" ADD CONSTRAINT "communication_item_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_item" ADD CONSTRAINT "communication_item_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_item_date" ADD CONSTRAINT "communication_item_date_item_place_id_communication_item_place_id_fk" FOREIGN KEY ("item_place_id") REFERENCES "public"."communication_item_place"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_item_place" ADD CONSTRAINT "communication_item_place_item_id_communication_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."communication_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_item_place" ADD CONSTRAINT "communication_item_place_place_id_communication_place_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."communication_place"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_item_place" ADD CONSTRAINT "communication_item_place_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_level" ADD CONSTRAINT "communication_level_place_id_communication_place_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."communication_place"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_place" ADD CONSTRAINT "communication_place_instead_of_communication_place_id_fk" FOREIGN KEY ("instead_of") REFERENCES "public"."communication_place"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_request" ADD CONSTRAINT "communication_request_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_request" ADD CONSTRAINT "communication_request_item_id_communication_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."communication_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_request" ADD CONSTRAINT "communication_request_handled_by_user_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_settings" ADD CONSTRAINT "communication_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "communication_design_item_idx" ON "communication_design" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "communication_item_date_day_idx" ON "communication_item_date" USING btree ("day");--> statement-breakpoint
CREATE INDEX "communication_request_state_idx" ON "communication_request" USING btree ("state");
--> statement-breakpoint
-- Story 22.1: the starting places and weeks per level, all changeable in Settings. Only new tables are filled.
INSERT INTO "communication_place" ("id", "name", "column_name", "icon", "weekday", "spots", "position", "first_only", "instead_of") VALUES
  ('01940000-0000-7000-8000-000000007801', 'Stage', 'Stage', 'mic', 0, 1, 1, false, NULL),
  ('01940000-0000-7000-8000-000000007803', 'Friday email, coming up', 'Friday email', 'mail', 5, 2, 3, false, NULL),
  ('01940000-0000-7000-8000-000000007802', 'Friday email, featured', 'Friday email', 'mail', 5, 1, 2, true, '01940000-0000-7000-8000-000000007803'),
  ('01940000-0000-7000-8000-000000007804', 'Pre-service slides', 'Slides', 'monitor', 0, 10, 4, false, NULL),
  ('01940000-0000-7000-8000-000000007805', 'Lobby slides', 'Slides', 'monitor', 0, 10, 5, false, NULL),
  ('01940000-0000-7000-8000-000000007806', 'Social', 'Social', 'share', 4, NULL, 6, false, NULL),
  ('01940000-0000-7000-8000-000000007807', 'Website', 'Website', 'globe', 4, NULL, 7, false, NULL),
  ('01940000-0000-7000-8000-000000007808', 'Church Center', 'Church Center', 'church', 4, NULL, 8, false, NULL),
  ('01940000-0000-7000-8000-000000007809', 'Print', 'Print', 'printer', NULL, NULL, 9, false, NULL);--> statement-breakpoint
INSERT INTO "communication_level" ("place_id", "level", "weeks") VALUES
  ('01940000-0000-7000-8000-000000007801', 1, 3),
  ('01940000-0000-7000-8000-000000007801', 2, 2),
  ('01940000-0000-7000-8000-000000007802', 1, 1),
  ('01940000-0000-7000-8000-000000007803', 1, 4),
  ('01940000-0000-7000-8000-000000007803', 2, 3),
  ('01940000-0000-7000-8000-000000007803', 3, 3),
  ('01940000-0000-7000-8000-000000007803', 4, 2),
  ('01940000-0000-7000-8000-000000007804', 1, 6),
  ('01940000-0000-7000-8000-000000007804', 2, 4),
  ('01940000-0000-7000-8000-000000007805', 1, 6),
  ('01940000-0000-7000-8000-000000007805', 2, 4),
  ('01940000-0000-7000-8000-000000007805', 3, 2),
  ('01940000-0000-7000-8000-000000007805', 4, 2),
  ('01940000-0000-7000-8000-000000007806', 1, 3),
  ('01940000-0000-7000-8000-000000007806', 3, 1),
  ('01940000-0000-7000-8000-000000007807', 1, 4),
  ('01940000-0000-7000-8000-000000007808', 1, 4),
  ('01940000-0000-7000-8000-000000007808', 2, 3),
  ('01940000-0000-7000-8000-000000007808', 3, 3),
  ('01940000-0000-7000-8000-000000007808', 4, 2),
  ('01940000-0000-7000-8000-000000007808', 5, 1);
