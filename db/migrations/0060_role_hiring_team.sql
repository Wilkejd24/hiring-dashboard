CREATE TABLE "role_team_member" (
	"role_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_team_member_role_id_user_id_pk" PRIMARY KEY("role_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "hiring_lead_id" uuid;--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "limited_to_team" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "role_team_member" ADD CONSTRAINT "role_team_member_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_team_member" ADD CONSTRAINT "role_team_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "role_team_member_user_idx" ON "role_team_member" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_hiring_lead_id_user_id_fk" FOREIGN KEY ("hiring_lead_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;