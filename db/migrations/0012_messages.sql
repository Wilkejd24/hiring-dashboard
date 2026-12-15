CREATE TYPE "public"."message_kind" AS ENUM('update', 'decision', 'acknowledgment', 'applicant_link', 'step_sent');--> statement-breakpoint
CREATE TYPE "public"."message_status" AS ENUM('sending', 'sent', 'failed');--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE 'message_sent';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE 'message_failed';--> statement-breakpoint
ALTER TYPE "public"."application_history_kind" ADD VALUE 'contact_logged';--> statement-breakpoint
CREATE TABLE "message" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"kind" "message_kind" NOT NULL,
	"template_id" uuid,
	"to_email" text NOT NULL,
	"reply_to" text,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"status" "message_status" DEFAULT 'sending' NOT NULL,
	"provider_id" text,
	"failure" text,
	"attempts" integer DEFAULT 1 NOT NULL,
	"redacted" boolean DEFAULT false NOT NULL,
	"idempotency_key" text NOT NULL,
	"sent_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "message_sent_at_when_sent" CHECK (("message"."status" = 'sent') = ("message"."sent_at" is not null)),
	CONSTRAINT "message_attempts_positive" CHECK ("message"."attempts" >= 1),
	CONSTRAINT "message_failure_when_failed" CHECK (("message"."status" = 'failed') = ("message"."failure" is not null)),
	CONSTRAINT "message_failure_allowed" CHECK ("message"."failure" is null or "message"."failure" in ('refused', 'unreachable')),
	CONSTRAINT "message_subject_length" CHECK (char_length("message"."subject") between 1 and 200),
	CONSTRAINT "message_body_length" CHECK (char_length("message"."body") between 1 and 10000)
);
--> statement-breakpoint
CREATE TABLE "message_template" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" "message_kind" NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"retired_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_template_kind_sendable" CHECK ("message_template"."kind" in ('update', 'decision'))
);
--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_template_id_message_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."message_template"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_sent_by_user_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_template" ADD CONSTRAINT "message_template_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_template" ADD CONSTRAINT "message_template_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_application_created_idx" ON "message" USING btree ("application_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "message_template_name_lower_idx" ON "message_template" USING btree (lower("name"));
--> statement-breakpoint
-- E05-REQ-16: the five starter templates, with fixed ids (src/comms/starter-templates.ts holds the same text).
INSERT INTO "message_template" ("id", "name", "kind", "subject", "body") VALUES
	('0193c000-0000-7000-8000-000000000001', 'Application update', 'update', 'Your application for {role title}', 'Hi {first name},

Thank you for your interest in the {role title} position at Christ Community Church. We have your application and are still reviewing candidates. We''ll be in touch as soon as we have news to share.

Thank you for your patience.

{sender name}
Christ Community Church'),
	('0193c000-0000-7000-8000-000000000002', 'Next step', 'update', 'Next step for {role title}', 'Hi {first name},

Thank you for the time you''ve given so far to the {role title} process. We''d like to invite you to the next step. I''ll follow up with the details, and you can reply to this email with any questions.

We''re grateful for your interest in serving at Christ Community Church.

{sender name}
Christ Community Church'),
	('0193c000-0000-7000-8000-000000000003', 'Not moving forward', 'decision', 'Your application for {role title}', 'Hi {first name},

Thank you for applying for the {role title} position and for the time you gave to the process. After careful and prayerful consideration, we have decided not to move forward with your application.

We''re grateful for your interest in Christ Community Church and wish you every blessing in what comes next.

{sender name}
Christ Community Church'),
	('0193c000-0000-7000-8000-000000000004', 'Position filled', 'decision', 'The {role title} position has been filled', 'Hi {first name},

Thank you for your interest in the {role title} position. I wanted to let you know personally that the position has now been filled.

We''re grateful you considered serving with us, and we wish you every blessing.

{sender name}
Christ Community Church'),
	('0193c000-0000-7000-8000-000000000005', 'Welcome aboard', 'decision', 'Welcome to Christ Community Church', 'Hi {first name},

We''re delighted to welcome you as our new {role title}! Thank you for your patience through the process. I''ll be in touch soon about next steps and your first days with us.

We''re so glad you''re joining us.

{sender name}
Christ Community Church');
