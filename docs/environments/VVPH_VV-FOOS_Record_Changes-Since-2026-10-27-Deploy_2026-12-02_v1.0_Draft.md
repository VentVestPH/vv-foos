# Record: changes deployed since the 2026-10-27 deploy

**Date:** 2026-12-02 · **Status:** Draft · **Basis:** read from `origin/develop` and `gh run list`; nothing was run, pulled or tested.

## Purpose

Klent's last deploy was `6a5feac` (PR #9, 2026-10-27 08:25 +08:00). John Buena told Klent on 2026-12-02 that he deployed something. This record lists everything that reached the live project `hilieyehhecrlccdveta` between those two points, so the work can be updated or optimised later. Klent will return to it once his other project is finished. No follow-up work is scheduled.

## Deploys

20 commits, 7 merged PRs or pushes, all with a successful Deploy workflow run. Authors are johnbuena and alrey008. Each row is one run of `.github/workflows/deploy.yml`.

| Deployed (UTC) | PR or commit | Author | What it shipped | Migration or function |
| :---- | :---- | :---- | :---- | :---- |
| 2026-10-30 11:35 | #10 Users admin edit (6 commits) | johnbuena | The Users page edits and adds staff. The server blocks removing or deactivating the last admin. `admin-users` gains `update` and `create` actions, a shared `_shared/staff-admin.ts` and unit tests. | Edge Function `admin-users`, deployed by hand |
| 2026-11-04 12:27 | #11 Inline edit sections | alrey008 | Inline editing on record pages, reorderable sections, editable tasks and events, edit dialogs and an engagement panel for companies and contacts. | none |
| 2026-11-04 13:17 | #12 Candidate add and polish | alrey008 | Add Candidate form (`CandidateNewPage.tsx`, about 800 lines), Import from Sheets, click-to-edit More Details, requisition names on the candidate list. | none |
| 2026-11-04 13:58 | #13 Default views | alrey008 | Requisitions and Candidates open on each person's last-loaded view, falling back to the shared Default. | `20261104000001_view_defaults.sql` |
| 2026-11-06 01:43 | #14 Change requests from the 2026-11-05 review | alrey008 | A to F sourcer and manager grades replace the star display. Candidate statuses reworked. Search covers requisition title and code. The requisition candidate table drops Shortlisted and Rank for grades. `validate.sql` check 9 added. | `20261105000001`, `20261105000002`, `20261105000003` |
| 2026-12-02 02:25 | #15 | johnbuena | Rows-per-page selector on candidates (25, 50, 100, All; saved per person). Search, filters, sort and page held in the URL so Back restores them. Return to search button. Searches saved to Recently Viewed. | none |
| 2026-12-02 03:05 | `f41b38f` | johnbuena | No file changes. Triggers the Cloudflare build after the API token was replaced. | none |

## Schema changes

- `ats_view_defaults`: one row per person and list, RLS limits every verb to `staff_id = auth.uid()`. A shared Default requisition view is inserted, owned by the candidate Default's owner or the first active admin.
- `candidate_profiles.sourcer_grade` and `manager_grade`: check constraint on A, B, C, D, F. The 335 existing star ratings were copied to `sourcer_grade` as 3 = C, 2 = D, 1 = F (John confirmed 2026-11-06). `star_grade` stays and imports still write it. A trigger converts a new star value to a sourcer grade when none is set. A sourcer may write `sourcer_grade` and `grade_comment` only.
- `candidate_statuses`: Candidate to Review Info, Placed and Submitted are retired with `is_active = false`. In Pursuit is added. Sort order is Talent Pool, Sent InMail I (Linkedin), In Pursuit, Flag, Resume Provided, Reference Provider, Do Not Pursue, Rejected. Holders of a retired status keep it.
- `candidate_list`: adds `sourcer_grade`, `manager_grade`, `requisition_search`. `application_pipeline`: adds `sourcer_grade`, `manager_grade`, `sourcer_name`. Both replaced in place with columns appended.

## Open points

1. **`admin-users` redeployed 2026-12-02 04:36 UTC (resolved).** Edge Functions are not deployed by the workflow. The live function was version 2, updated 2026-10-30 11:19 UTC, about 9 minutes before John's `update` and `create` commits (11:28 and 11:29 UTC), so it probably lacked them. Klent ran `supabase functions deploy admin-users --project-ref hilieyehhecrlccdveta --use-api` from `develop` at `24b95fe`. Live is now version 3, ACTIVE. The Users page edit and add actions were not tested against it.
2. **No browser tests ran.** The integration job is manual (`workflow_dispatch`). CI covered static checks, build, guards and unit tests only. About 6,000 lines of list and record UI have had no Playwright run.
3. **`requisition_search` is unmeasured.** It is a correlated aggregate per candidate over 73,023 candidates. It costs nothing when unreferenced, but a search that uses it has not been timed.
4. **Cloudflare build result not checked.** GitHub shows only that each push triggered it.
5. **Documents not updated.** `CLAUDE.md` still describes `candidate_list` and the star grade as of the 2026-10-27 state, and counts tests, migrations and call sites that these 20 commits changed. Reconcile when the work resumes.
