ALTER TYPE "public"."app_role" ADD VALUE 'staff';--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "app_role" DROP DEFAULT;