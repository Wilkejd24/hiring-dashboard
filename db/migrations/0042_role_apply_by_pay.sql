ALTER TABLE "role" ADD COLUMN "apply_by" date;--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "pay_min" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "pay_max" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "pay_unit" text;--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_pay_unit_known" CHECK ("role"."pay_unit" is null or "role"."pay_unit" in ('hour','week','month','year'));--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_pay_min_positive" CHECK ("role"."pay_min" is null or "role"."pay_min" > 0);--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_pay_max_not_below_min" CHECK ("role"."pay_max" is null or ("role"."pay_min" is not null and "role"."pay_max" >= "role"."pay_min"));--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_pay_unit_with_min" CHECK (("role"."pay_unit" is null) = ("role"."pay_min" is null));