-- Story 6.6: legal holds (E06-REQ-07..10). hiring_app gets SELECT, INSERT, UPDATE, DELETE from the
-- default privileges of 0009_app_role (no GRANT needed); the purge (story 6.7) deletes released holds with their candidate.
CREATE TABLE "legal_hold" (
	"id" uuid PRIMARY KEY NOT NULL,
	"person_id" uuid,
	"role_id" uuid,
	"reason" text NOT NULL,
	"placed_by" uuid NOT NULL,
	"placed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"released_by" uuid,
	"released_at" timestamp with time zone,
	CONSTRAINT "legal_hold_one_scope" CHECK (("legal_hold"."person_id" is null) <> ("legal_hold"."role_id" is null)),
	CONSTRAINT "legal_hold_reason_length" CHECK (char_length("legal_hold"."reason") between 1 and 1000),
	CONSTRAINT "legal_hold_released_together" CHECK (("legal_hold"."released_at" is null) = ("legal_hold"."released_by" is null))
);
--> statement-breakpoint
ALTER TABLE "legal_hold" ADD CONSTRAINT "legal_hold_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_hold" ADD CONSTRAINT "legal_hold_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_hold" ADD CONSTRAINT "legal_hold_placed_by_user_id_fk" FOREIGN KEY ("placed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_hold" ADD CONSTRAINT "legal_hold_released_by_user_id_fk" FOREIGN KEY ("released_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "legal_hold_active_person_idx" ON "legal_hold" USING btree ("person_id") WHERE "legal_hold"."released_at" is null and "legal_hold"."person_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "legal_hold_active_role_idx" ON "legal_hold" USING btree ("role_id") WHERE "legal_hold"."released_at" is null and "legal_hold"."role_id" is not null;