CREATE TABLE "communication_attachment" (
	"id" uuid PRIMARY KEY NOT NULL,
	"request_id" uuid,
	"spot" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"link" text,
	"storage_key" text,
	"name" text DEFAULT '' NOT NULL,
	"media_type" text,
	"size_bytes" integer,
	"thumbnail_key" text,
	"note" text DEFAULT '' NOT NULL,
	"added_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "communication_attachment_storage_key" UNIQUE("storage_key"),
	CONSTRAINT "communication_attachment_spot_allowed" CHECK ("communication_attachment"."spot" in ('inspiration', 'extra')),
	CONSTRAINT "communication_attachment_one_thing" CHECK (("communication_attachment"."link" is null) <> ("communication_attachment"."storage_key" is null)),
	CONSTRAINT "communication_attachment_file_whole" CHECK ("communication_attachment"."storage_key" is null or ("communication_attachment"."media_type" is not null and "communication_attachment"."size_bytes" is not null and "communication_attachment"."name" <> '')),
	CONSTRAINT "communication_attachment_link_length" CHECK (char_length("communication_attachment"."link") <= 500),
	CONSTRAINT "communication_attachment_note_length" CHECK (char_length("communication_attachment"."note") <= 200),
	CONSTRAINT "communication_attachment_key_shape" CHECK ("communication_attachment"."storage_key" ~ '^[a-z]+/[0-9a-f-]{36}$'),
	CONSTRAINT "communication_attachment_small_key_shape" CHECK ("communication_attachment"."thumbnail_key" ~ '^[a-z]+/[0-9a-f-]{36}$')
);
--> statement-breakpoint
ALTER TABLE "communication_attachment" ADD CONSTRAINT "communication_attachment_request_id_communication_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."communication_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_attachment" ADD CONSTRAINT "communication_attachment_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "communication_attachment_request_idx" ON "communication_attachment" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "communication_attachment_unsent_idx" ON "communication_attachment" USING btree ("added_by") WHERE "communication_attachment"."request_id" is null;