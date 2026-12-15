ALTER TYPE "public"."application_history_kind" ADD VALUE 'safeguard_check_updated';--> statement-breakpoint
CREATE TABLE "safeguard_check" (
	"application_id" uuid NOT NULL,
	"item" text NOT NULL,
	"state" text NOT NULL,
	"set_at" timestamp with time zone DEFAULT now() NOT NULL,
	"set_by" uuid NOT NULL,
	CONSTRAINT "safeguard_check_pk" PRIMARY KEY("application_id","item"),
	CONSTRAINT "safeguard_check_item_key" CHECK ("safeguard_check"."item" ~ '^[a-z_]{1,40}$'),
	CONSTRAINT "safeguard_check_state_key" CHECK ("safeguard_check"."state" ~ '^[a-z_]{1,40}$')
);
--> statement-breakpoint
ALTER TABLE "safeguard_check" ADD CONSTRAINT "safeguard_check_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safeguard_check" ADD CONSTRAINT "safeguard_check_set_by_user_id_fk" FOREIGN KEY ("set_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- The app role's rights on the new table. The default privileges of 0009_app_role already give them; granted again here so the table never depends on which role ran the migration.
GRANT SELECT, INSERT, UPDATE, DELETE ON "safeguard_check" TO hiring_app;
