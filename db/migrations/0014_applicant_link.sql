CREATE TABLE "applicant_link" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"replaced_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "applicant_link" ADD CONSTRAINT "applicant_link_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "applicant_link_token_hash_idx" ON "applicant_link" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "applicant_link_one_live_idx" ON "applicant_link" USING btree ("application_id") WHERE "applicant_link"."replaced_at" is null;--> statement-breakpoint
CREATE INDEX "applicant_link_application_id_idx" ON "applicant_link" USING btree ("application_id");