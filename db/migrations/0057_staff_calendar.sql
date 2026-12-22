CREATE TABLE "staff_calendar_connection" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"google_email" text NOT NULL,
	"refresh_token_sealed" "bytea" NOT NULL,
	"status" text NOT NULL,
	"connected_at" timestamp with time zone NOT NULL,
	CONSTRAINT "staff_calendar_connection_email_length" CHECK (char_length("staff_calendar_connection"."google_email") between 1 and 254),
	CONSTRAINT "staff_calendar_connection_status_known" CHECK ("staff_calendar_connection"."status" in ('connected', 'reconnect_needed'))
);
--> statement-breakpoint
ALTER TABLE "staff_calendar_connection" ADD CONSTRAINT "staff_calendar_connection_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;