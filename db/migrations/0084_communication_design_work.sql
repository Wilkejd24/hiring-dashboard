CREATE TABLE "communication_design_work" (
	"job_id" uuid PRIMARY KEY NOT NULL,
	"sent_on" date,
	"first_draft_on" date,
	"final_on" date,
	"brief" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"draft_link" text DEFAULT '' NOT NULL,
	"facts" text,
	"facts_note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "communication_design_work_facts_allowed" CHECK ("communication_design_work"."facts" in ('right', 'wrong'))
);
--> statement-breakpoint
ALTER TABLE "communication_design_work" ADD CONSTRAINT "communication_design_work_job_id_communication_job_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."communication_job"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Design work from before now is copied from the plan's item to the request it belongs to. Nothing is moved or dropped.
-- An item nobody sent a request for gets one, already answered and seen, with the design's own id.
INSERT INTO "communication_request" ("id", "requested_by", "what", "audience", "on_date", "state", "item_id", "handled_by", "answers", "answer_seen_at", "created_at")
SELECT DISTINCT ON (i."id") d."id", i."created_by", i."title", i."audience", i."event_date", 'accepted', i."id", i."created_by",
	jsonb_build_object('needs', '["tell", "design"]'::jsonb, 'when', CASE WHEN i."event_date" IS NULL THEN 'none' ELSE 'date' END, 'time', coalesce(i."event_time", ''), 'place', '', 'text', '{}'::jsonb, 'lists', '{}'::jsonb, 'readOver', false),
	now(), i."created_at"
FROM "communication_design" d
JOIN "communication_item" i ON i."id" = d."item_id"
WHERE NOT EXISTS (SELECT 1 FROM "communication_request" r WHERE r."item_id" = i."id")
ORDER BY i."id", d."created_at" DESC, d."id" DESC;--> statement-breakpoint
INSERT INTO "communication_job" ("id", "request_id", "kind", "owner_id", "due_on", "done_on", "created_at")
SELECT DISTINCT ON (d."item_id") gen_random_uuid(), r."id", 'design', i."owner_id",
	coalesce(d."final_on", CASE WHEN d."brief"->'touched' ? 'finalOn' THEN nullif(d."brief"->'values'->>'finalOn', '')::date END,
		(SELECT min(x."day") - 1 FROM "communication_item_place" p JOIN "communication_item_date" x ON x."item_place_id" = p."id" WHERE p."item_id" = i."id" AND d."brief"->'placeIds' ? p."place_id"::text)),
	CASE WHEN d."state" = 'approved' THEN (d."updated_at" AT TIME ZONE 'America/Chicago')::date END, d."created_at"
FROM "communication_design" d
JOIN "communication_item" i ON i."id" = d."item_id"
JOIN LATERAL (SELECT q."id" FROM "communication_request" q WHERE q."item_id" = i."id" ORDER BY q."created_at", q."id" LIMIT 1) r ON true
ORDER BY d."item_id", d."created_at" DESC, d."id" DESC
ON CONFLICT ("request_id", "kind") DO NOTHING;--> statement-breakpoint
-- Anything past "to send" was sent. A draft that was back is still with the design team until someone says it is done.
INSERT INTO "communication_design_work" ("job_id", "sent_on", "first_draft_on", "final_on", "brief", "created_at", "updated_at")
SELECT DISTINCT ON (d."item_id") j."id", CASE WHEN d."state" <> 'to_send' THEN coalesce(d."sent_on", (d."updated_at" AT TIME ZONE 'America/Chicago')::date) END, d."first_draft_on", d."final_on", d."brief", d."created_at", d."updated_at"
FROM "communication_design" d
JOIN LATERAL (SELECT q."id" FROM "communication_request" q WHERE q."item_id" = d."item_id" ORDER BY q."created_at", q."id" LIMIT 1) r ON true
JOIN "communication_job" j ON j."request_id" = r."id" AND j."kind" = 'design'
ORDER BY d."item_id", d."created_at" DESC, d."id" DESC;--> statement-breakpoint
UPDATE "communication_job" j SET "done_on" = (d."updated_at" AT TIME ZONE 'America/Chicago')::date
FROM (SELECT DISTINCT ON ("item_id") "item_id", "state", "updated_at" FROM "communication_design" ORDER BY "item_id", "created_at" DESC, "id" DESC) d
JOIN LATERAL (SELECT q."id" FROM "communication_request" q WHERE q."item_id" = d."item_id" ORDER BY q."created_at", q."id" LIMIT 1) r ON true
WHERE j."request_id" = r."id" AND j."kind" = 'design' AND d."state" = 'approved' AND j."done_on" IS NULL;
