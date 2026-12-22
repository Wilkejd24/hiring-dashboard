CREATE TABLE "inbound_email" (
	"provider_email_id" text PRIMARY KEY NOT NULL,
	"outcome" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inbound_email_outcome_allowed" CHECK ("inbound_email"."outcome" in ('pending', 'forwarding', 'reply', 'forwarded', 'not_forwarded', 'dropped'))
);
--> statement-breakpoint
CREATE TABLE "message_reply" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"user_id" uuid,
	"provider_email_id" text NOT NULL,
	"from_email" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"automatic" boolean DEFAULT false NOT NULL,
	"files" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"opened_at" timestamp with time zone,
	"copy_sent_at" timestamp with time zone,
	CONSTRAINT "message_reply_body_length" CHECK (char_length("message_reply"."body") <= 20000)
);
--> statement-breakpoint
CREATE TABLE "reply_address" (
	"token" text PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "message_reply" ADD CONSTRAINT "message_reply_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_reply" ADD CONSTRAINT "message_reply_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply_address" ADD CONSTRAINT "reply_address_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply_address" ADD CONSTRAINT "reply_address_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inbound_email_outcome_idx" ON "inbound_email" USING btree ("outcome","received_at");--> statement-breakpoint
CREATE UNIQUE INDEX "message_reply_provider_idx" ON "message_reply" USING btree ("provider_email_id");--> statement-breakpoint
CREATE INDEX "message_reply_application_idx" ON "message_reply" USING btree ("application_id","received_at");--> statement-breakpoint
CREATE INDEX "message_reply_unopened_idx" ON "message_reply" USING btree ("application_id") WHERE "message_reply"."opened_at" is null and not "message_reply"."automatic";--> statement-breakpoint
CREATE UNIQUE INDEX "reply_address_conversation_idx" ON "reply_address" USING btree ("application_id",coalesce("user_id", '00000000-0000-0000-0000-000000000000'::uuid));
