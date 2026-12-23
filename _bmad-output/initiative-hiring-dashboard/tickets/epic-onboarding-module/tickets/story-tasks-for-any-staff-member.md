# Story 20.3: Tasks for any staff member

A person with the Staff level (no part in hiring) can own an onboarding task: "Prepare desk and keys", "Meet Jordan at the east entrance". They see that task and finish it, and learn nothing else about hiring.

## Giving a task
- The person list in the checklist and task dialogs includes active Staff, marked "Staff". Today it holds only people who can see candidates.
- Changing someone's level to Staff keeps their open tasks. Deactivating them works as it does now.

## What the owner sees
- Home, "Needs you today": their open tasks that are due within 7 days or late, late first. Each: task title, "for Jordan Ellis, starts Monday, January 18", "Late" or when it is due, and "Mark done". Later tasks are one tap away ("See all your tasks").
- `/my-tasks`: all of their open tasks and those done in the last 30 days, with the task's written details. No Onboarding tile or menu entry, no link to the person page or profile.
- From the hire: name, role title and start date only. No email, phone, notes, status, other tasks, or other people's names.
- Only while the onboarding is active and the hire is not archived. Cancelled, archived or reassigned: the task is gone at once.
- People who can open Onboarding keep what they have; their own tasks already show in Needs you. Nothing shows twice.

## Limited roles
Giving someone a task in a limited role is a choice by the person giving it: the dialog says "<Name> will see <hire>'s name, role and start date." for any Staff owner. It gives no other access.

## Rules
- One new permission-free read and one action in the access layer, both bound to "assigned to me", re-checked inside the transaction. A task id of someone else's answers as if it did not exist. Both are recorded, ids only.
- Marking done uses the existing path and history. No note is asked for.
- No email. No migration expected.

## Tests
Staff owner sees and finishes only their own; another person's id; cancelled, archived, reassigned, deactivated; limited role; the exact fields returned; managers' lists unchanged; the staff-access lists updated with real decisions.
