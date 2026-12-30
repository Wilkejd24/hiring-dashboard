ALTER TABLE "onboarding" ADD COLUMN "fits" jsonb;--> statement-breakpoint
ALTER TABLE "onboarding_template_task" ADD COLUMN "only_for" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "onboarding_template_task" ADD CONSTRAINT "onboarding_template_task_only_for_known" CHECK ("onboarding_template_task"."only_for" <@ array['employee', 'contractor', 'full_time', 'pastor', 'keys', 'computer', 'charge_card', 'office', 'amazon']::text[]);--> statement-breakpoint
-- Story 26.9: the church's own list, as a new template. Existing templates and started onboardings are not touched.
INSERT INTO "onboarding_template" ("id", "name") VALUES ('0193c000-0000-7000-8000-00000000b000', 'Staff starting') ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "onboarding_template_task" ("id", "template_id", "position", "title", "details", "assignee_kind", "hire_task_kind", "due_day", "only_if_minors", "only_for")
SELECT v.id::uuid, t.id, v.position, v.title, v.details, v.assignee_kind, v.hire_task_kind, v.due_day, v.only_if_minors, v.only_for
FROM (VALUES
	('0193c000-0000-7000-8000-00000000b001', 1, 'Write the job description', NULL, 'hiring_manager', NULL, -30, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b002', 2, 'Receive the signed offer letter', NULL, 'hiring_manager', NULL, -21, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b003', 3, 'Background check done, before they start', NULL, 'office', NULL, -15, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b004', 4, 'Send the welcome', NULL, 'hiring_manager', NULL, -14, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b005', 5, 'Send the forms: W-4, IL-W-4, EFT authorization, and their part of the I-9', 'The papers are not kept here.', 'payroll', NULL, -14, false, '{employee}'::text[]),
	('0193c000-0000-7000-8000-00000000b006', 6, 'Send the W-9', 'The papers are not kept here.', 'payroll', NULL, -14, false, '{contractor}'::text[]),
	('0193c000-0000-7000-8000-00000000b007', 7, 'Insurance enrollment', 'The papers are not kept here.', 'payroll', NULL, -14, false, '{full_time}'::text[]),
	('0193c000-0000-7000-8000-00000000b008', 8, 'Update the salary worksheet and give it to payroll', 'Pastors: no Social Security or Medicare withheld.', 'office', NULL, -14, false, '{employee}'::text[]),
	('0193c000-0000-7000-8000-00000000b009', 9, 'Housing allowance settled', NULL, 'payroll', NULL, -14, false, '{pastor}'::text[]),
	('0193c000-0000-7000-8000-00000000b00a', 10, 'Order a charge card', NULL, 'office', NULL, -14, false, '{charge_card}'::text[]),
	('0193c000-0000-7000-8000-00000000b00b', 11, 'Order or set up a computer or iPad', NULL, 'tech', NULL, -14, false, '{computer}'::text[]),
	('0193c000-0000-7000-8000-00000000b00c', 12, 'Send us a photo and a short bio', NULL, 'new_hire', 'upload', -14, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b00d', 13, 'Workplace clean and ready', NULL, 'office', NULL, -7, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b00e', 14, 'Set up email in Google and add them to the church calendar', NULL, 'tech', NULL, -7, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b00f', 15, 'Invite them to the staff portal and choose their modules', NULL, 'hiring_manager', NULL, -7, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b010', 16, 'Access to Planning Center', NULL, 'office', NULL, -7, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b011', 17, 'Access to OneDrive and the Shared staff Drive', NULL, 'tech', NULL, -7, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b012', 18, 'Add their email to the copy machine for scans', NULL, 'tech', NULL, -7, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b013', 19, 'Accounts the role needs, such as Amazon', NULL, 'office', NULL, -7, false, '{amazon}'::text[]),
	('0193c000-0000-7000-8000-00000000b014', 20, 'Get keys and fob ready', NULL, 'office', NULL, -7, false, '{keys}'::text[]),
	('0193c000-0000-7000-8000-00000000b015', 21, 'Name and title on the door', NULL, 'office', NULL, -7, false, '{office}'::text[]),
	('0193c000-0000-7000-8000-00000000b016', 22, 'Ask staff to send a welcome note or email', NULL, 'hiring_manager', NULL, -7, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b017', 23, 'Add them to the spreadsheet', NULL, 'office', NULL, -7, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b018', 24, 'Staff handbook acknowledged', NULL, 'new_hire', 'acknowledge', -3, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b019', 25, 'Emergency contact', NULL, 'new_hire', 'details', -3, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b01a', 26, 'Child-safety policy acknowledged', NULL, 'new_hire', 'acknowledge', -3, true, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b01b', 27, 'Hand over keys and fob', NULL, 'office', NULL, 0, false, '{keys}'::text[]),
	('0193c000-0000-7000-8000-00000000b01c', 28, 'Hand over the computer or iPad', NULL, 'tech', NULL, 0, false, '{computer}'::text[]),
	('0193c000-0000-7000-8000-00000000b01d', 29, 'Hand over the charge card', NULL, 'office', NULL, 0, false, '{charge_card}'::text[]),
	('0193c000-0000-7000-8000-00000000b01e', 30, 'Check their I-9 documents', 'Due within 3 business days. The papers are not kept here.', 'payroll', NULL, 0, false, '{employee}'::text[]),
	('0193c000-0000-7000-8000-00000000b01f', 31, 'Building tour, with the copy room', NULL, 'hiring_manager', NULL, 0, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b020', 32, 'Introduce them to the staff', NULL, 'hiring_manager', NULL, 0, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b021', 33, 'Go over the job description, responsibilities, hours, office hours, dress and meetings', NULL, 'hiring_manager', NULL, 0, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b022', 34, 'Show how receipts and reimbursements work, with the account sheet', NULL, 'office', NULL, 5, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b023', 35, 'Share key dates', NULL, 'hiring_manager', NULL, 5, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b024', 36, 'Share what is happening around the church and in other ministries', NULL, 'hiring_manager', NULL, 5, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b025', 37, 'Introduce them to the congregation, and to individual members', NULL, 'hiring_manager', NULL, 5, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b026', 38, 'Photo and bio in the app and on the website', NULL, 'office', NULL, 5, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b027', 39, 'Set a date to create goals', NULL, 'hiring_manager', NULL, 5, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b028', 40, 'Report the new hire to the state', 'Within 20 days. The payroll provider may do it.', 'payroll', NULL, 20, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b029', 41, '30-day check-in', NULL, 'hiring_manager', NULL, 30, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b02a', 42, '60-day check-in', 'Ask what is going well, what is hard, and what they need.', 'hiring_manager', NULL, 60, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b02b', 43, '90-day check-in', 'Ask what is going well, what is hard, and what they need.', 'hiring_manager', NULL, 90, false, '{}'::text[]),
	('0193c000-0000-7000-8000-00000000b02c', 44, 'Mandated reporter training', NULL, 'new_hire', 'tick', 90, true, '{}'::text[])
) AS v(id, position, title, details, assignee_kind, hire_task_kind, due_day, only_if_minors, only_for)
JOIN "onboarding_template" t ON t.id = '0193c000-0000-7000-8000-00000000b000';--> statement-breakpoint
-- The files the new hire reads are the ones the first template already has, if any.
UPDATE "onboarding_template_task" n SET "company_file_id" = o."company_file_id"
FROM "onboarding_template_task" o
WHERE n."template_id" = '0193c000-0000-7000-8000-00000000b000' AND n."hire_task_kind" = 'acknowledge' AND o."template_id" = '0193c000-0000-7000-8000-0000000000e1' AND o."title" = n."title";
