ALTER TABLE "user" ADD COLUMN "applicant_alerts" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "role_team_member" ADD COLUMN "new_applicant_alerts" boolean DEFAULT false NOT NULL;