CREATE TABLE "onboarding_answer" (
	"onboarding_id" uuid NOT NULL,
	"question" text NOT NULL,
	"body" text NOT NULL,
	"answered_at" timestamp with time zone NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "onboarding_answer_onboarding_id_question_pk" PRIMARY KEY("onboarding_id","question"),
	CONSTRAINT "onboarding_answer_question_known" CHECK ("onboarding_answer"."question" in ('before', 'since')),
	CONSTRAINT "onboarding_answer_body_length" CHECK (char_length("onboarding_answer"."body") between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "onboarding_answer" ADD CONSTRAINT "onboarding_answer_onboarding_id_onboarding_id_fk" FOREIGN KEY ("onboarding_id") REFERENCES "public"."onboarding"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Story 20.4: "60-day check-in" and "90-day check-in" join the saved starter template, only while it still holds its
-- 30-day check-in, and each only if no task there has its title or falls on its day. Same owner and conditions as
-- the 30-day one. No other template and no onboarding already started is touched; with no such row nothing happens.
WITH thirty AS (
	SELECT "template_id", "assignee_kind", "assignee_user_id", "hire_task_kind", "only_if_minors", "only_if_ministerial"
	FROM "onboarding_template_task"
	WHERE "template_id" = '0193c000-0000-7000-8000-0000000000e1' AND lower("title") = '30-day check-in' AND "due_day" = 30
	LIMIT 1
), added AS (
	INSERT INTO "onboarding_template_task" ("id", "template_id", "position", "title", "details", "assignee_kind", "assignee_user_id", "due_day", "only_if_minors", "only_if_ministerial", "hire_task_kind")
	SELECT v."id"::uuid, t."template_id",
		(SELECT max("position") FROM "onboarding_template_task" WHERE "template_id" = t."template_id") + v."n",
		v."title", 'Ask what is going well, what is hard, and what they need.', t."assignee_kind", t."assignee_user_id", v."due_day", t."only_if_minors", t."only_if_ministerial", t."hire_task_kind"
	FROM thirty t
	CROSS JOIN (VALUES
		('0193c000-0000-7000-8000-0000000000f9', 1, '60-day check-in', 60),
		('0193c000-0000-7000-8000-0000000000fa', 2, '90-day check-in', 90)
	) AS v("id", "n", "title", "due_day")
	WHERE NOT EXISTS (
		SELECT 1 FROM "onboarding_template_task" x
		WHERE x."template_id" = t."template_id" AND (lower(btrim(x."title")) = v."title" OR x."due_day" = v."due_day")
	)
	ON CONFLICT ("id") DO NOTHING
	RETURNING "template_id"
)
UPDATE "onboarding_template" SET "updated_at" = now() WHERE "id" IN (SELECT "template_id" FROM added);
