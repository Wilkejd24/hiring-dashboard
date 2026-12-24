CREATE TABLE "planning_center_connection" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"sealed" "bytea" NOT NULL,
	"connected_by" uuid NOT NULL,
	"connected_at" timestamp with time zone NOT NULL,
	"checked_at" timestamp with time zone,
	"read_at" timestamp with time zone NOT NULL,
	"refused" boolean DEFAULT false NOT NULL,
	CONSTRAINT "planning_center_connection_one_row" CHECK ("planning_center_connection"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "planning_center_event" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"on_date" date NOT NULL,
	"time" text DEFAULT '' NOT NULL,
	"place" text DEFAULT '' NOT NULL,
	"listed" boolean NOT NULL,
	"skipped_at" timestamp with time zone,
	"request_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "planning_center_connection" ADD CONSTRAINT "planning_center_connection_connected_by_user_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planning_center_event" ADD CONSTRAINT "planning_center_event_request_id_communication_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."communication_request"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "planning_center_event_date_idx" ON "planning_center_event" USING btree ("on_date");--> statement-breakpoint
CREATE INDEX "planning_center_event_request_idx" ON "planning_center_event" USING btree ("request_id");