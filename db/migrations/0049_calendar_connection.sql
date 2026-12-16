CREATE TABLE "calendar_connection" (
	"id" uuid PRIMARY KEY NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"provider" text NOT NULL,
	"google_email" text NOT NULL,
	"scopes" text NOT NULL,
	"refresh_token_sealed" "bytea" NOT NULL,
	"key_version" smallint DEFAULT 1 NOT NULL,
	"status" text NOT NULL,
	"reconnect_needed_at" timestamp with time zone,
	"connected_by" uuid NOT NULL,
	"connected_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_connection_singleton_key" UNIQUE("singleton"),
	CONSTRAINT "calendar_connection_singleton_true" CHECK ("calendar_connection"."singleton"),
	CONSTRAINT "calendar_connection_provider_google" CHECK ("calendar_connection"."provider" = 'google'),
	CONSTRAINT "calendar_connection_email_length" CHECK (char_length("calendar_connection"."google_email") between 1 and 254),
	CONSTRAINT "calendar_connection_status_known" CHECK ("calendar_connection"."status" in ('connected', 'reconnect_needed')),
	CONSTRAINT "calendar_connection_reconnect_time" CHECK (("calendar_connection"."status" = 'reconnect_needed') = ("calendar_connection"."reconnect_needed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "scheduling_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"working_hours" jsonb NOT NULL,
	"length_minutes" integer DEFAULT 60 NOT NULL,
	"buffer_minutes" integer DEFAULT 15 NOT NULL,
	"min_notice_hours" integer DEFAULT 24 NOT NULL,
	"lookahead_days" integer DEFAULT 14 NOT NULL,
	"slot_step_minutes" integer DEFAULT 30 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scheduling_settings_single_row" CHECK ("scheduling_settings"."id" = 1),
	CONSTRAINT "scheduling_settings_length_range" CHECK ("scheduling_settings"."length_minutes" between 15 and 240),
	CONSTRAINT "scheduling_settings_buffer_range" CHECK ("scheduling_settings"."buffer_minutes" between 0 and 120),
	CONSTRAINT "scheduling_settings_notice_range" CHECK ("scheduling_settings"."min_notice_hours" between 0 and 336),
	CONSTRAINT "scheduling_settings_lookahead_range" CHECK ("scheduling_settings"."lookahead_days" between 1 and 60),
	CONSTRAINT "scheduling_settings_step_known" CHECK ("scheduling_settings"."slot_step_minutes" in (15, 30, 60))
);
--> statement-breakpoint
ALTER TABLE "calendar_connection" ADD CONSTRAINT "calendar_connection_connected_by_user_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduling_settings" ADD CONSTRAINT "scheduling_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;