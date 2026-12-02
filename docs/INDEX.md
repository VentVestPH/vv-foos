# VV-FOOS Documentation Index

**Project:** VentVest Front Office OS (VV-FOOS) · **Last updated:** 2026-09-14

Documentation for the FOOS CRM and ATS programme. Every claim is marked as measured, verified live, or estimated. Where a document contradicts an earlier one, the newer measurement wins and the discrepancy is recorded rather than quietly corrected.

## Settled decisions, so they are not relitigated

| Item | Decision | Date |
| :---- | :---- | :---- |
| Host | **Cloudflare Pages**, static assets only. Vercel is not used and `vercel.json` is deleted | 2026-09-14 |
| Supabase plan | **Pro** | 2026-09-14 |
| Environments | **Two, and only two.** A developer's local stack, and the Cloudflare Pages site on the existing project `hilieyehhecrlccdveta` (Singapore). No develop project, no staging, no preview environment | 2026-09-14 |
| Frontend | `foos_redesign_2` is the only tree anyone changes. The two siblings are archived | 2026-09-02 |

## Start here

| If you want | Read |
| :---- | :---- |
| What exists today and what is missing | `reference/` System State and Inventory |
| What is left to do | `plan/` the improvement plan, workstream table |
| How to deploy, and what must be set in the Supabase Dashboard | `environments/` the cutover runbook |
| Why CI failed and how to write a test that does not | `reference/` the CI runbook |
| How the Zoho migration and the Singapore move went | `environments/` the migration record |
| What the 2026-10-27 Zoho check found, the top-up and the reconcile tooling | `environments/` the top-up record |
| What John and alrey008 deployed between 2026-10-27 and 2026-12-02, and what is still unchecked | `environments/` the changes-since-2026-10-27 record |
| What changed in a recent UI pass | `ux-and-motion/` the pass records |
| The script for user acceptance testing | `uat/`, **incomplete**: no steps for Accounts, Contacts, Deals or Users |

## Folders

Folder names carry no number. Numbering was dropped on 2026-09-14: after eight folders were deleted the sequence had gaps, and a number that has to be maintained is a number that goes wrong.

| Folder | Holds |
| :---- | :---- |
| `plan/` | The improvement plan and its workstream table, the goals document, the parked and blocked register, and the `goal-armed/` brief for Goal 6 |
| `reference/` | Reference material that stays true: the CI runbook |
| `ux-and-motion/` | Records of each UI pass, written after the work. Three: requisitions, candidates, deals |
| `environments/` | Local development, the cutover runbook, the Zoho and Singapore migration record |
| `uat/` | The acceptance script. Written 2026-09-01 and not extended since; it must be brought up to the current 27 routes before Gate 5 |

## What was removed on 2026-09-14, and why

Eight folders and 47 files were deleted in three passes. All of them are the working papers of workstreams that are complete, or were superseded by a document that measures the same thing more recently. **Everything is recoverable from git history**; nothing was archived to another directory because git is the archive.

| Removed | Reason |
| :---- | :---- |
| `plan/` workstream V and W goal documents | V is 13 of 13, W is 24 of 24 |
| `03-plan/goal-armed/` briefs for goals 1 to 5 and 7 to 11 | Those goals are complete, so the brief can never usefully be armed again. `goal-6.md` and `_always.md` remain |
| `reference/` Drive source index | The Drive pull finished on 2026-09-09 |
| `ux-and-motion/` UX and Motion Discovery spec | Workstreams G and R are 10 of 10 and 8 of 8. Its survey was also 80 percent out: it counted 76 `.tsx` files, 13,792 lines and 7 stylesheets against 137, 24,819 and 21 today |
| `01-current-state/` | Superseded. The inventory is now `reference/`, and the defect register is `tests/qa/DEFECT_LOG.md` |
| `02-taleo-fidelity/` | Workstream C is 17 of 17 |
| `04-research/` | One-off research whose conclusions are absorbed into the plan |
| `06-notes/` | A single session note, superseded by the second brain |
| `08-performance/` | Workstream K is 12 of 12 |
| `10-discovery/` | Screen-by-screen discovery, superseded by the product |
| `11-component-audit/` | Workstream V is 13 of 13 |
| `12-full-audit/` | Goal 5 is complete, and its remaining-work list was stale |

## Naming

`VVPH_<ProjectCode>_<DocType>_<Descriptive-Name>_v<major.minor>.<ext>`

**The version is enough.** Status and date do not belong in a filename: both change, and renaming a file to record that breaks every reference to it. They live in the document's metadata table instead. Files created before 2026-09-14 still carry `_<date>_<Status>` and are left alone rather than renamed, because the cross-references between them cite the full filename.
