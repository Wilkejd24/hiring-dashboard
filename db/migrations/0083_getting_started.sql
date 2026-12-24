CREATE TABLE "getting_started" (
	"user_id" uuid NOT NULL,
	"item" text NOT NULL,
	"state" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "getting_started_user_id_item_pk" PRIMARY KEY("user_id","item"),
	CONSTRAINT "getting_started_state_allowed" CHECK ("getting_started"."state" in ('done', 'skipped'))
);
--> statement-breakpoint
ALTER TABLE "getting_started" ADD CONSTRAINT "getting_started_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;