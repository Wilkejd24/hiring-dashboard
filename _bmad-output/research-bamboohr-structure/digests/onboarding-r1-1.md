# BambooHR digest: onboarding, offboarding, new hire packet, documents, e-signatures (r1-1)

- **Scope:** What BambooHR does after a candidate reaches "Hire": creating the employee record, the New Hire Packet (self-onboarding), onboarding and offboarding task lists, notifications, documents and files, and e-signatures. Written for a small church deciding whether to build an onboarding module after its hiring tool's "Hired" state.
- **Files read (29):** 960688, 587299, 587653, 587615, 587617, 587621, 587627, 587629, 587631, 1467415, 588009, 588010, 588011, 588014, 1376515, 1492609, 641334, 557531, 557535, 557536, 557537, 557539, 721525, 587287, 588048, 2005136, 640097, 1492921, 587361 (plain-text captures under `crawl/arts/`).
- **Accessed:** 2026-12-15. Everything below is paraphrased. Many captures keep only the section headings of collapsed accordion panels and drop the body text, so several FAQ answers are missing (see Gaps).

## 1. Objects and relations

- **Candidate to employee handoff:** you set the candidate's status to Hire and click Add New Employee. The application data pre-fills part of the Add Employee form, and the admin adds the rest. [https://help.bamboohr.com/s/article/587653] [https://help.bamboohr.com/s/article/960688]
- **Duplicate guard:** if the candidate already exists as an employee, the Hire status is greyed out. Admins are told to use a custom inactive status such as "Hired, already in system" instead. [https://help.bamboohr.com/s/article/587653]
- **Job opening on hire:** the hire step has a checkbox (on by default) to close the opening and remove the public posting. Leave it unchecked when hiring several people for the same role. The careers page updates at once; free job boards can take 2–3 days. [https://help.bamboohr.com/s/article/587299] [https://help.bamboohr.com/s/article/587653]
- **Employees who skip hiring:** you can add them by hand from the People tab or Home. To keep reporting complete, BambooHR suggests adding them as a candidate first and then hiring them. [https://help.bamboohr.com/s/article/587299]
- **Employee record key fields:** Hire Date is the anchor date. It drives time off, benefit eligibility, which onboarding tasks are assigned, and when email alerts fire. Other fields include an optional employee number (auto-numbering is turned on by support), a payroll provider selector, and a "self-service access" toggle. A Full Admin can change which fields the Add Employee form shows; making a field required needs support. [https://help.bamboohr.com/s/article/587299]
- **New Hire Packet (NHP):** an object for each hire, created from the Add Employee page ("Save & Create New Hire Packet"). It is built from an **NHP template** and then edited for that person. Parts: welcome message and video; when, where and other info; editable personal fields; Get to Know You questions; tasks to complete; first-day schedule. [https://help.bamboohr.com/s/article/588009]
- **NHP template fields:**
  - Internal name (the new hire never sees it).
  - Welcome message (pre-filled default) plus an optional video URL (YouTube, Vimeo or Wistia).
  - "When, Where, and Other Info": arrival time and place, who to contact with questions, and free-text tips (what to wear, parking, lunch).
  - Get to Know You email audience (all employees, or filtered by status, department, location or division).
  - Up to 9 Get to Know You questions.
  - Optional first-day schedule of up to 10 events, each with time, title, icon and description, in a chosen time zone.

  You can keep several templates (for example by location or department), and duplicate or delete them. [https://help.bamboohr.com/s/article/1376515]
- **Fields the new hire can fill in:**
  - Name (including preferred name), birth date, SSN, gender and marital status.
  - Address, phones and email, and social links.
  - Emergency contacts, photo and education history.
  - With BambooHR Payroll, also direct deposit and tax withholding.

  The admin can add more fields, but only ones that are already on the Add Employee form. [https://help.bamboohr.com/s/article/588014] [https://help.bamboohr.com/s/article/588009]
- **Onboarding template:** made of **task lists** (a title and an icon; the system also supplies a "Miscellaneous" list) that hold **tasks**. Offboarding uses the same structure. [https://help.bamboohr.com/s/article/587615]
- **Task fields:**
  - Name, description and list.
  - One assignee only.
  - Due date relative to the hire date (onboarding) or the termination date (offboarding).
  - When to notify: about 15 minutes after the task is imported, on the due date at 5 AM company time, or N days before the due date at 5 AM.
  - File attachments taken from company Files, including e-signature templates. Signing defaults to optional but can be made required before the task can be completed.
  - If the assignee is the new hire: an "allow file upload" option that can be made required.
  - Eligibility filters ("Import this task when onboarding…") so a task applies only to certain employees.

  [https://help.bamboohr.com/s/article/587615]
- **Template versus per-employee copy:** activating onboarding copies the current template onto the employee's Onboarding tab. You can edit that copy (add, edit or delete tasks; "Add items from template") without touching the template. Template edits can optionally be pushed to employees with active lists ("Update existing employee tasklist items"). [https://help.bamboohr.com/s/article/587615] [https://help.bamboohr.com/s/article/587617]
- **Which tasks appear in the packet:** only tasks assigned to the new hire that are due on or before the hire date. Everything else sits under "Other tasks" and is worked in the inbox after the start date. [https://help.bamboohr.com/s/article/588009] [https://help.bamboohr.com/s/article/587615]
- **Documents versus Files:**
  - **Files** are company-wide items such as handbooks and policies. They can be shared with people or groups or kept private to Full Admins.
  - **Documents** are per-employee folders on the profile. Subfolders exist only on Documents, and adding a folder adds it for every employee.
  - Features upload automatically into set folders: task attachments go to "Tasklist Attachments", employee uploads to "Employee Uploads", e-signed files to "Signed Documents", hiring material to "Resumes and Applications", and info-update proofs to "Workflow Attachments".

  [https://help.bamboohr.com/s/article/587287] [https://help.bamboohr.com/s/article/640097]
- **E-signature template:** a PDF, DOC or DOCX of up to 10 MB. It holds signer fields and a default folder for the signed copy. **Placeholders** ("Add Employee Info") fill in current employee data. Only standard fields and the latest row of historical tables work; multi-row tables such as assets cannot be used. Signing order can include other signers, such as the manager. [https://help.bamboohr.com/s/article/557531] [https://help.bamboohr.com/s/article/557537] [https://help.bamboohr.com/s/article/588048] [https://help.bamboohr.com/s/article/557535]
- **Signed Documents report:** lists every document sent for signature with completed and pending counts and the sent date. Drill-in shows each request's status, requested and signed dates, and requester. Actions: request more signatures, send a reminder to one person or all, cancel, print, and skip a signer (admin only). The report cannot be shared. [https://help.bamboohr.com/s/article/557539]
- **Audit trail on signed documents:** each record keeps request and sign times, the names and emails of requester and signers, their IP addresses, and a unique document ID. [https://help.bamboohr.com/s/article/721525]
- **Access level for a new hire:** none is needed to complete the NHP. Sending the packet gives temporary, limited access, which is removed once the packet is finished, until access is granted on the hire date. Turning on self-service access when adding the employee sends a login email on the hire date. [https://help.bamboohr.com/s/article/1492609] [https://help.bamboohr.com/s/article/587299]
- **Access needed for tasks and signing:** assigning a task to an employee requires that they have system access. All e-signature signers also need an access level. [https://help.bamboohr.com/s/article/587615] [https://help.bamboohr.com/s/article/1492921]

## 2. Workflows step by step

- **Hire through to the packet:**
  1. Set the candidate's status to Hire.
  2. Choose whether to close the job, then click Add New Employee.
  3. Fill in the pre-filled form, including Hire Date and email.
  4. Tick "send a new hire packet". Some fields drop off the admin form because the hire will fill them in.
  5. Click Save & Create New Hire Packet. The employee record is created at this point.

  [https://help.bamboohr.com/s/article/587653] [https://help.bamboohr.com/s/article/588009]
- **Building the packet for one hire:**
  1. Confirm the email address.
  2. Pick a template. With only one template it is chosen automatically, and its content pulls in.
  3. Optionally change editable fields and the intro or Get to Know You settings for this person.
  4. Choose tasks with "Add Task List(s)". Tasks whose filters match the employee are pre-checked. You can reorder, edit or delete tasks for this person, or add one-off tasks, without changing the template.
  5. Adjust the first-day schedule if needed.
  6. Preview, then Send (or Save & Send Later).

  [https://help.bamboohr.com/s/article/588009]
- **When the packet is actually sent:**
  - If the hire date is today or in the future, it sends at once.
  - If the hire date is in the past, it sends the next day.
  - If the hire date is more than 14 days in the past, it does not send.

  "Send later" sends from the employee's Onboarding tab, where you can also track progress or cancel. [https://help.bamboohr.com/s/article/588009]
- **What the new hire sees:**
  1. Welcome email with a Get Started button.
  2. Create a password, tied to the personal email until day one and to the work email after that.
  3. Welcome message and video, when and where, contact, and instructions.
  4. Personal details and photo.
  5. Get to Know You answers.
  6. Tasks, including signing and uploads.
  7. A confirmation screen with when and where again, teammates' contact details, and the first-day schedule.

  The hire can step back through the packet without losing entries, and it works on mobile. [https://help.bamboohr.com/s/article/588010]
- **Onboarding tasks:** activating onboarding notifies every assignee. Assignees open tasks from the email or from the Onboarding section of their in-app inbox, where they tick tasks off, comment and attach files. A finished task drops to the bottom of the list with who completed it and when. [https://help.bamboohr.com/s/article/587627]
- **First day:** the Get to Know You or Welcome email goes out to colleagues on the hire date, if the packet was completed beforehand. Self-service login begins that day, and tasks due after the hire date continue in the inbox. [https://help.bamboohr.com/s/article/588011] [https://help.bamboohr.com/s/article/588010]
- **Offboarding:** activate offboarding on the employee profile, which copies the offboarding template. Due dates are calculated from the termination date, and there is a step to enter an expected termination date. If any task filters depend on empty fields, you are asked to fill those fields first. The detailed steps were collapsed in the capture. [https://help.bamboohr.com/s/article/587621] [https://help.bamboohr.com/s/article/587615]
- **Rehires:** tasks completed during the earlier employment move to "View Task History". [https://help.bamboohr.com/s/article/587627]

## 3. Who does what, and which notifications fire

- **HR admin (Full Admin):** builds templates and task lists in Settings, adds the employee, sends and tracks the packet, and runs the Signed Documents report. Only an admin can skip a signer. [https://help.bamboohr.com/s/article/587615] [https://help.bamboohr.com/s/article/557539]
- **Manager:** BambooHR files the "customize a task list" and "activate onboarding" articles under "BambooHR for Managers". The manager can be a task assignee or a later signer on a document. [https://help.bamboohr.com/s/article/587617] [https://help.bamboohr.com/s/article/587621] [https://help.bamboohr.com/s/article/557536]
- **Notifications to the new hire:**
  - Welcome invitation, sent as soon as the packet goes out.
  - Reminders to finish the packet at 2 weeks, 1 week and 3 days before the hire date.

  The wording of packet emails cannot be changed. [https://help.bamboohr.com/s/article/588011]
- **Notification to the admin:** "Review Get to Know You answers", sent to the admin who sent the packet once it is completed, with a link to hide the answers before the hire date. [https://help.bamboohr.com/s/article/588011]
- **Notifications to the company:**
  - "Welcome New Hire" goes to all active employees, or the filtered audience, on the hire date. Recipients do not need BambooHR access.
  - With 5 or more welcomes on one day, they are combined into a single summary email.

  [https://help.bamboohr.com/s/article/588011] [https://help.bamboohr.com/s/article/1376515]
- **Task notifications:**
  - Assignment: one email per assignee listing all their tasks, sent when the employee's hire date is today or later.
  - Due-date change: the assignee is emailed straight away.
  - Completion by someone else: the assignee is told.
  - Comments and attachments: emailed to everyone in the thread, but not to the assigner unless they have commented.
  - Optional Task Reminder alert, set up in Email Alerts: fires on or before or after due dates, with a set time zone and send time and a custom subject and body.

  [https://help.bamboohr.com/s/article/587629] [https://help.bamboohr.com/s/article/587631]
- **E-signature notifications:**
  - Request: a Review & Sign email.
  - Reminders: sent by hand from the report.
  - Next signer: notified once the previous signer finishes.
  - Completion: all signers and the requester are emailed.

  Signers can save and finish later, and a stored signature is reused. [https://help.bamboohr.com/s/article/557536] [https://help.bamboohr.com/s/article/557535]

## 4. Design details worth copying, and pitfalls

- **Worth copying:** a single "Hire → Add employee" action that pre-fills from the application and offers "send packet" in the same step. [https://help.bamboohr.com/s/article/587653]
- **Worth copying:** due dates set relative to the hire or termination date, plus filter-based eligibility, so one template serves many roles. [https://help.bamboohr.com/s/article/587615]
- **Worth copying:** a clear rule for what goes in the pre-start packet (tasks assigned to the hire and due on or before day one). Everything else becomes an ordinary task. [https://help.bamboohr.com/s/article/588009]
- **Worth copying:** a "when and where" block (time, place, contact, what to bring or wear, parking) plus a short first-day schedule. This is cheap to build and high value for a church. [https://help.bamboohr.com/s/article/1376515]
- **Worth copying:** a staged reminder schedule for an unfinished packet, and an admin chance to hide welcome answers before they go out. [https://help.bamboohr.com/s/article/588011]
- **Worth copying:** files sort themselves into folders by source (task attachments, uploads, signed documents). [https://help.bamboohr.com/s/article/587287]
- **Worth copying:** signature tasks can block completion until signed (required versus optional). [https://help.bamboohr.com/s/article/588010]
- **Pitfall:** without a Hire Date the employee gets no emails, and the packet will not send if the hire date is more than 14 days past. [https://help.bamboohr.com/s/article/588011] [https://help.bamboohr.com/s/article/588009]
- **Pitfall:** a work mailbox that does not exist yet makes the welcome email bounce, adds a suppression on that address, and alerts the Account Owner. Use the personal email before day one. [https://help.bamboohr.com/s/article/587299]
- **Pitfall:** the welcome email to colleagues is skipped if the hire finishes after the hire date or leaves packet tasks undone. [https://help.bamboohr.com/s/article/588011]
- **Pitfall:** the new hire can remove the Education and Emergency Contacts sections even when they are marked required. [https://help.bamboohr.com/s/article/588010]
- **Pitfall:** onboarding signatures work in the web app only, not the mobile app. Notification emails can land in spam, so add the sender to the allow list. [https://help.bamboohr.com/s/article/588009] [https://help.bamboohr.com/s/article/557536]
- **Pitfall:** deleting a task from an employee's list also deletes its comments and attachments, though signed documents stay. Pushing template edits can change every active list. [https://help.bamboohr.com/s/article/587617] [https://help.bamboohr.com/s/article/587615]
- **Pitfall:** e-sign legality depends on the jurisdiction (UETA and ESIGN), and people may ask to sign on paper. If the subscription is cancelled, the customer must download the signed documents. [https://help.bamboohr.com/s/article/721525]

## 5. Admin-only or restricted

- **Admin-only setup:** onboarding and offboarding templates, NHP templates and Email Alerts all live in Settings. Customizing the Add Employee form is Full Admin only, and making a field required needs support. [https://help.bamboohr.com/s/article/587615] [https://help.bamboohr.com/s/article/587299]
- **Restricted report:** the Signed Documents report cannot be shared. People with custom access see only the templates shared with them. [https://help.bamboohr.com/s/article/557539]
- **Employee access level:** employees see only the Home, My Info, People, Hiring and Files tabs, depending on what is granted. The welcome login email goes to the company URL, or asks for identity management or 2-step login if those are on. [https://help.bamboohr.com/s/article/587361]

## Gaps / could not find

- **Task filters:** the "Task filters", "Add optional or required documents", "Edit templates" and "Example template" sections were collapsed, so the filter fields and their operators are not described. [https://help.bamboohr.com/s/article/587615]
- **Activation and offboarding:** the steps to activate onboarding or offboarding, the Offboarding tab, and the expected termination date flow are headings only. How a termination record links to offboarding is not described. [https://help.bamboohr.com/s/article/587621]
- **Packet FAQ:** answers on required-only-in-packet fields, editing a sent packet, missing tasks, rehires, a required photo, and stopping or hiding Get to Know You were not captured. [https://help.bamboohr.com/s/article/1492609]
- **E-signature FAQ:** answers (group requests, redirecting a request, signer changes when reporting lines change, blank placeholders) were not captured. [https://help.bamboohr.com/s/article/1492921]
- **Documents FAQ:** body text was not captured. [https://help.bamboohr.com/s/article/2005136]
- **Hints & Tips video page:** it is empty apart from links. [https://help.bamboohr.com/s/article/641334]
- **Offer letter:** the step is only mentioned in passing. [https://help.bamboohr.com/s/article/960688]
- **Not described anywhere:**
  - Task dependencies or ordering logic.
  - Overall progress percentages beyond "track progress".
  - Data model or API details.
  - Exactly which candidate fields carry over to the employee record.
  - Packet expiry, or what the "Delete all uncompleted tasks" section says.
  - The contents of the sample checklist PDFs, which were attachments and not captured. [https://help.bamboohr.com/s/article/1467415]
